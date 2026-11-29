import { stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { projectFile, smokeProject } from "./project";
import { scenarioSchema, suiteSchema, type Scenario } from "./suite";

export async function readSuite(file: string) {
  const source: unknown = file.endsWith(".json")
    ? await Bun.file(file).json()
    : (await import(pathToFileURL(file).href)).default;
  return suiteSchema.parse(source);
}

const authoredCase = scenarioSchema.omit({ id: true, definition: true, source: true }).extend({
  prompt: z.string().min(1).optional(),
  watch: z.array(z.string().min(1)).default([]),
});

async function readCase(options: {
  root: string;
  definition: string;
  skills: Set<string>;
}): Promise<Scenario> {
  const { root, definition, skills } = options;
  const file = await projectFile({ root, name: definition });
  const authored = authoredCase.parse(await Bun.file(file).json());
  const sibling = path.posix.join(path.posix.dirname(definition), "SKILL.md");
  const source = authored.prompt === undefined && skills.has(sibling) ? sibling : definition;
  const prompt =
    source === definition
      ? authored.prompt
      : await Bun.file(await projectFile({ root, name: source })).text();
  if (!prompt) throw new Error("Supply a prompt or put the case beside SKILL.md");
  return scenarioSchema.parse({
    ...authored,
    id: path.basename(definition, ".eval.json"),
    prompt,
    source,
    definition,
    watch: [...new Set([definition, source, ...authored.watch])],
  });
}

export async function discoverSuite(directory: string) {
  const { root, roots, suites } = await smokeProject(directory);
  const skills = new Set<string>();
  const files = new Set<string>();
  for (const name of roots) {
    const folder = await projectFile({ root, name });
    const entry = await stat(folder).catch((error: unknown) => {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
      throw error;
    });
    if (!entry) continue;
    if (!entry.isDirectory()) throw new Error("Expected a folder: " + name);
    for await (const file of new Bun.Glob("**/{SKILL.md,*.eval.json}").scan({
      cwd: folder,
      followSymlinks: false,
      onlyFiles: false,
    })) {
      const location = path.posix.join(name, file);
      await projectFile({ root, name: location });
      (path.basename(file) === "SKILL.md" ? skills : files).add(location);
    }
  }
  const cases: Scenario[] = [];
  for (const definition of [...files].sort()) {
    try {
      cases.push(await readCase({ root, definition, skills }));
    } catch (error) {
      throw new Error(
        definition + ": " + (error instanceof Error ? error.message : "Invalid case"),
      );
    }
  }
  for (const definition of suites) {
    const suite = await readSuite(await projectFile({ root, name: definition }));
    for (const scenario of suite.cases)
      cases.push({ ...scenario, definition: scenario.definition ?? definition });
  }
  return suiteSchema.parse({ version: 1, skills: [...skills].sort(), cases });
}
