import { expect, test } from "bun:test";
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { addSmokeCase } from "./author";
import { renderSmokeSuite } from "./render";
import { runSmoke } from "./run";

test("a new skill and its second case appear without registration; untested skill edits stay visible", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "eval-author-"));
  const folder = "skills/shipping";
  try {
    const first = { directory, folder, id: "shipment-code", newSkill: true };
    expect((await addSmokeCase(first)).created).toHaveLength(2);
    const document = path.join(directory, folder, "SKILL.md");
    const original = await readFile(document, "utf8");
    expect((await addSmokeCase(first)).problem).toContain("already exists");
    await addSmokeCase({ ...first, id: "international-code", newSkill: false });
    await expect(addSmokeCase({ ...first, folder: "skills/other" })).rejects.toThrow("unique");
    expect(await Bun.file(path.join(directory, "skills/other/SKILL.md")).exists()).toBe(false);
    expect(await readFile(document, "utf8")).toBe(original);
    await mkdir(path.join(directory, "skills/translation"));
    await writeFile(path.join(directory, "skills/translation/SKILL.md"), "Translate a word.");
    const { suite } = await renderSmokeSuite(directory);
    if (!suite) throw new Error("Missing rendered suite");
    expect(suite.cases.map((c) => c.id)).toEqual(["international-code", "shipment-code"]);
    expect(suite.cases[0]?.prompt).toBe(original);
    const report = await runSmoke({
      base: suite,
      candidate: suite,
      changed: ["skills/translation/SKILL.md"],
      execute: () => {
        throw new Error("Unexpected call");
      },
    });
    expect(report.cases).toEqual([]);
    expect(report.uncovered).toEqual(["skills/translation/SKILL.md"]);
    expect(report.incomplete).toBe(true);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("custom roots load cases and explicit suites, reject duplicate IDs and preserve existing files", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "eval-project-"));
  try {
    await writeFile(
      path.join(directory, "agent-evals.json"),
      JSON.stringify({ roots: ["prompts"], suites: ["existing.json"] }),
    );
    await writeFile(
      path.join(directory, "existing.json"),
      JSON.stringify({ version: 1, cases: [] }),
    );
    const add = { directory, folder: "prompts", id: "delivery", newSkill: false };
    await addSmokeCase(add);
    const file = path.join(directory, "prompts/delivery.eval.json");
    const original = await readFile(file, "utf8");
    await expect(addSmokeCase(add)).rejects.toThrow();
    expect(await readFile(file, "utf8")).toBe(original);
    const legacy = {
      id: "other",
      description: "Other",
      prompt: "Name the color.",
      input: "Green",
      standard: { text: "green" },
      watch: ["colors/**"],
    };
    const saveSuite = (id: string) =>
      writeFile(
        path.join(directory, "existing.json"),
        JSON.stringify({ version: 1, cases: [{ ...legacy, id }] }),
      );
    await saveSuite("other");
    expect((await renderSmokeSuite(directory)).suite?.cases.map((item) => item.id)).toEqual([
      "delivery",
      "other",
    ]);
    await saveSuite("delivery");
    expect((await renderSmokeSuite(directory)).problem).toContain("unique");
    await symlink(tmpdir(), path.join(directory, "prompts/external"));
    await expect(addSmokeCase({ ...add, folder: "prompts/external" })).rejects.toThrow(
      "symbolic link",
    );
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
});
