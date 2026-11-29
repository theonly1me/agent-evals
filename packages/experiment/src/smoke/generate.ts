import { APICallError, generateText, jsonSchema, Output, tool } from "ai";
import type { Budget } from "./budget";
import { languageModel } from "./provider";
import type { Execute } from "./run";
import { modelPrice, type Settings } from "./settings";

export function executor(options: { settings: Settings; budget: Budget }): Execute {
  const { settings, budget } = options;
  const provider = languageModel(settings);
  return async ({ scenario, signal }) => {
    if (!provider.model) return { problem: provider.problem ?? "provider unavailable" };
    const request = {
      system: scenario.prompt,
      prompt: scenario.input,
      tools: scenario.tools,
      output: scenario.outputSchema,
    };
    const booking = budget.reserve({
      payload: request,
      price: modelPrice(settings),
      maxOutput: settings.maxOutputTokens,
    });
    if (!booking.settle) return { problem: booking.problem };
    try {
      const tools = Object.fromEntries(
        scenario.tools.map((item) => [
          item.name,
          tool({ description: item.description, inputSchema: jsonSchema(item.schema) }),
        ]),
      );
      const result = await generateText({
        model: provider.model,
        system: scenario.prompt,
        prompt: scenario.input,
        tools,
        output: scenario.outputSchema
          ? Output.object({ schema: jsonSchema(scenario.outputSchema) })
          : undefined,
        maxOutputTokens: settings.maxOutputTokens,
        maxRetries: 0,
        abortSignal: AbortSignal.any([signal, budget.deadline, AbortSignal.timeout(60000)]),
        providerOptions: settings.provider === "openai" ? { openai: { store: false } } : undefined,
      });
      booking.settle({
        input: result.totalUsage.inputTokens,
        output: result.totalUsage.outputTokens,
      });
      if (result.finishReason === "length" || result.finishReason === "error")
        return { problem: "provider returned an incomplete response" };
      return {
        value: {
          text: result.text,
          data: scenario.outputSchema ? result.output : null,
          calls: result.toolCalls.map((call) => ({ name: call.toolName, input: call.input })),
        },
      };
    } catch (error) {
      if (APICallError.isInstance(error) && error.statusCode)
        return { problem: `provider HTTP ${error.statusCode}` };
      return { problem: "provider request or structured response incomplete" };
    }
  };
}
