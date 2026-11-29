import { z } from "zod";

const price = z.strictObject({ input: z.number().nonnegative(), output: z.number().nonnegative() });
export const settingsSchema = z.strictObject({
  provider: z.enum(["openai", "anthropic", "openai-compatible"]).default("openai"),
  model: z
    .string()
    .regex(/^[a-zA-Z0-9._:/-]{1,128}$/)
    .default("gpt-6-luna"),
  selector: z.enum(["paths", "decisions", "model"]).default("paths"),
  baseURL: z.url().optional(),
  keyEnv: z
    .string()
    .regex(/^[A-Z][A-Z0-9_]*$/)
    .optional(),
  price: price.optional(),
  maxCostUsd: z.number().positive().default(0.1),
  maxCalls: z.number().int().min(1).default(16),
  maxOutputTokens: z.number().int().min(1).max(8192).default(1024),
  caseSeconds: z.number().positive().max(180).default(180),
  minutes: z.number().positive().max(25).default(20),
  blocking: z.boolean().default(false),
});
export type Settings = z.infer<typeof settingsSchema>;
export type Price = z.infer<typeof price>;

export function modelPrice(settings: Settings): Price | undefined {
  if (settings.price) return settings.price;
  if (settings.provider !== "openai") return undefined;
  if (settings.model === "gpt-6-luna") return { input: 0.1, output: 0.5 };
  if (settings.model === "gpt-6.1-terra") return { input: 1, output: 5 };
  return undefined;
}
