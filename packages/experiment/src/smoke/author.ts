import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { discoverSuite } from "./discover";
import { projectFile, smokeProject } from "./project";
import { publicName, type SmokeSuite } from "./suite";

export function uncoveredSkills(suite: SmokeSuite) {
  return (suite.skills ?? []).filter(
    (skill) =>
      !suite.cases.some(
        (scenario) =>
          scenario.source === skill ||
          scenario.watch.some((pattern) => new Bun.Glob(pattern).match(skill)),
      ),
  );
}

export async function addSmokeCase(options: {
  directory: string;
  folder: string;
  id: string;
  newSkill: boolean;
}) {
  if (!publicName.safeParse(options.id).success)
    return {
      problem:
        "Use a case ID of up to 80 letters, digits, dots, underscores, or hyphens. Start with a letter or digit.",
    };
  const { root, roots } = await smokeProject(options.directory);
  const folder = path.relative(root, path.resolve(root, options.folder));
  const directory = await projectFile({ root, name: folder });
  if (!roots.some((name) => folder === name || folder.startsWith(name + "/")))
    return { problem: "Choose a folder under a configured root: " + roots.join(", ") };
  const definition = path.join(folder, options.id + ".eval.json");
  const file = await projectFile({ root, name: definition });
  const skillPath = path.join(folder, "SKILL.md");
  const skill = await projectFile({ root, name: skillPath });
  const hasSkill = await Bun.file(skill).exists();
  if (options.newSkill && hasSkill) return { problem: "The skill already exists: " + skillPath };
  const description = "Return the destination code without extra words.";
  const input = "The destination code is LIL.";
  const example = {
    description,
    ...(hasSkill || options.newSkill ? {} : { prompt: description }),
    input,
    standard: { text: "LIL" },
  };
  const name = path.basename(folder);
  if (options.newSkill && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name))
    return { problem: "Use a lowercase skill folder name with optional hyphens." };
  await mkdir(directory, { recursive: true });
  if (options.newSkill) {
    await writeFile(
      skill,
      [
        "---",
        "name: " + name,
        "description: Extract a destination code from a shipment.",
        "---",
        "",
        description,
        "",
      ].join("\n"),
      { flag: "wx" },
    );
  }
  let written = false;
  try {
    await writeFile(file, JSON.stringify(example, null, 2) + "\n", { flag: "wx" });
    written = true;
    await discoverSuite(root);
  } catch (error) {
    if (written) await unlink(file);
    if (options.newSkill) await unlink(skill);
    throw error;
  }
  return { created: options.newSkill ? [skillPath, definition] : [definition] };
}
