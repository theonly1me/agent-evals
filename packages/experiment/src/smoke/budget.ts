import type { Price, Settings } from "./settings";

export function runBudget(settings: Settings) {
  const started = Date.now();
  const deadline = AbortSignal.timeout(Math.ceil(settings.minutes * 60000));
  const usage = { calls: 0, inputTokens: 0, outputTokens: 0, estimatedUsd: 0, unsettledUsd: 0 };
  function reserve(options: { payload: unknown; price: Price | undefined; maxOutput: number }) {
    const { price, maxOutput } = options;
    if (!price) return { problem: "configure input and output prices for this model" } as const;
    if (deadline.aborted) return { problem: "run deadline reached" } as const;
    if (usage.calls >= settings.maxCalls) return { problem: "model call limit reached" } as const;
    const maxInput = Buffer.byteLength(JSON.stringify(options.payload)) * 2 + 4096;
    const cost = (input: number, output: number) =>
      (input * price.input + output * price.output) / 1000000;
    const reservation = cost(maxInput, maxOutput);
    if (usage.estimatedUsd + usage.unsettledUsd + reservation > settings.maxCostUsd)
      return { problem: "cost limit reached" } as const;
    usage.calls++;
    usage.unsettledUsd += reservation;
    function settle(tokens: { input: number | undefined; output: number | undefined }) {
      if (tokens.input === undefined || tokens.output === undefined) return;
      usage.inputTokens += tokens.input;
      usage.outputTokens += tokens.output;
      usage.unsettledUsd = Math.max(0, usage.unsettledUsd - reservation);
      usage.estimatedUsd += cost(tokens.input, tokens.output);
    }
    return { settle } as const;
  }
  return {
    reserve,
    deadline,
    summary: () => ({ ...usage, seconds: (Date.now() - started) / 1000 }),
  };
}
export type Budget = ReturnType<typeof runBudget>;
