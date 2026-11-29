import { expect, test } from "bun:test";
import { runBudget } from "./budget";
import { executor } from "./generate";
import { runSmoke } from "./run";
import { settingsSchema } from "./settings";
import { suiteSchema } from "./suite";
import { z } from "zod";

const suite = (prompt: string) =>
  suiteSchema.parse({
    version: 1,
    cases: [
      {
        id: "color",
        description: "Name the green color",
        watch: ["prompt.md"],
        prompt,
        input: "Name the color",
        standard: { text: "green" },
      },
    ],
  });
test("a compatible endpoint confirms changed output, counts calls, and keeps a provider failure unscored", async () => {
  const requestSchema = z.object({ messages: z.array(z.object({ content: z.string() })) });
  let fail = false;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      if (fail) return Response.json({ error: { message: "unavailable" } }, { status: 429 });
      const payload = requestSchema.parse(await request.json());
      const text = payload.messages.some((message) => message.content === "original")
        ? "green"
        : "red";
      return Response.json({
        id: "fixture",
        object: "chat.completion",
        model: "fixture",
        created: 1,
        choices: [
          { index: 0, finish_reason: "stop", message: { role: "assistant", content: text } },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 },
      });
    },
  });
  process.env.AGENT_EVALS_FIXTURE_KEY = "synthetic";
  try {
    const settings = settingsSchema.parse({
      provider: "openai-compatible",
      model: "fixture",
      keyEnv: "AGENT_EVALS_FIXTURE_KEY",
      baseURL: server.url.href + "v1",
      price: { input: 1, output: 2 },
    });
    const budget = runBudget(settings);
    const execute = executor({ settings, budget });
    const result = await runSmoke({
      base: suite("original"),
      candidate: suite("changed"),
      changed: ["prompt.md"],
      execute,
    });
    expect(result.cases[0]?.status).toBe("regression");
    expect(budget.summary()).toMatchObject({
      calls: 4,
      inputTokens: 40,
      outputTokens: 8,
      unsettledUsd: 0,
    });
    fail = true;
    const outage = await runSmoke({ candidate: suite("changed"), changed: null, execute });
    expect(outage.cases[0]?.candidate).toEqual(["incomplete: provider HTTP 429"]);
    expect(outage.failed).toBe(false);
  } finally {
    delete process.env.AGENT_EVALS_FIXTURE_KEY;
    await server.stop(true);
  }
});
