import { expect, test } from "bun:test";
import { runSmoke } from "./run";
import { suiteSchema } from "./suite";

const suite = suiteSchema.parse({
  version: 1,
  cases: ["direct", "related"].map((id) => ({
    id,
    description: id,
    watch: [id + ".md"],
    related: ["shared/**"],
    prompt: id,
    input: "sample",
    standard: { text: "ok" },
  })),
});
const execute = async () => ({ value: { text: "ok" } });
test("a selector can omit an indirect match but cannot remove a watched case", async () => {
  const report = await runSmoke({
    base: suite,
    candidate: suite,
    changed: ["direct.md", "shared/file.ts"],
    execute,
    select: async () => [],
  });
  expect(report.cases.map((row) => row.id)).toEqual(["direct"]);
});
test("selection failure runs all eligible cases and reports the fallback", async () => {
  const report = await runSmoke({
    base: suite,
    candidate: suite,
    changed: ["shared/file.ts"],
    execute,
    select: async () => ["unknown"],
  });
  expect(report.cases.map((row) => row.reason)).toEqual([
    "selector unavailable, ran related cases",
    "selector unavailable, ran related cases",
  ]);
});
test("removing a case leaves the old standard visible and the run incomplete", async () => {
  const candidate = { version: suite.version, cases: suite.cases.slice(1) };
  const report = await runSmoke({ base: suite, candidate, changed: ["direct.md"], execute });
  expect(report.incomplete).toBe(true);
  expect(report.cases[0]).toMatchObject({ id: "direct", reason: "case removed", candidate: [] });
});
