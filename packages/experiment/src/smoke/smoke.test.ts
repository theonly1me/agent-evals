import { expect, test } from "bun:test";
import { runSmoke } from "./run";
import { suiteSchema } from "./suite";

function suite(prompt: string) {
  return suiteSchema.parse({
    version: 1,
    cases: [
      {
        id: "contract",
        description: "Return the requested word",
        watch: ["prompts/**"],
        prompt,
        input: "Name the color.",
        standard: { text: "green" },
      },
    ],
  });
}

test("a new violation needs two matched comparisons and an existing failure stays distinct", async () => {
  const calls: string[] = [];
  const report = await runSmoke({
    base: suite("old"),
    candidate: suite("new"),
    changed: ["prompts/color.md"],
    execute: async ({ scenario }) => {
      calls.push(scenario.prompt);
      return { value: { text: scenario.prompt === "old" ? "green" : "blue" } };
    },
  });
  expect(report.cases[0]?.status).toBe("regression");
  expect(calls).toEqual(["old", "new", "old", "new"]);
  const existing = await runSmoke({
    base: suite("old"),
    candidate: suite("new"),
    changed: null,
    execute: async () => ({ value: { text: "blue" } }),
  });
  expect(existing.cases[0]?.status).toBe("existing-failure");
});

test("an unrelated path uses no model and a timeout has no score", async () => {
  const request = {
    base: suite("same"),
    candidate: suite("same"),
    execute: async () => ({ problem: "Model timed out" }),
  };
  const irrelevant = await runSmoke({ ...request, changed: ["README.md"] });
  expect(irrelevant.cases).toHaveLength(0);
  const relevant = await runSmoke({ ...request, changed: ["prompts/color.md"] });
  expect(relevant.cases[0]?.status).toBe("incomplete");
});
