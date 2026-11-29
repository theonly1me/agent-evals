import { z } from "zod";

export const publicName = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}$/);
const description = z.string().trim().min(1).max(240);
const schemaObject = z.object({ type: z.literal("object") }).catchall(z.json());
const paths = z.array(z.string().min(1).max(300)).max(128);
export const repositoryPath = z
  .string()
  .min(1)
  .max(500)
  .refine(
    (value) =>
      !/[\\:]/.test(value) &&
      [...value].every((character) => character.charCodeAt(0) >= 32) &&
      value
        .split("/")
        .every((part) => part && part !== "." && part !== ".." && part.toLowerCase() !== ".git"),
  );
export const scenarioSchema = z.strictObject({
  id: publicName,
  definition: repositoryPath.optional(),
  source: repositoryPath.optional(),
  description,
  watch: paths.min(1),
  related: paths.default([]),
  prompt: z.string().min(1).max(120000),
  input: z.string().min(1).max(16000),
  tools: z
    .array(
      z.strictObject({
        name: publicName,
        description: z.string().min(1).max(16000),
        schema: schemaObject,
      }),
    )
    .max(32)
    .default([]),
  outputSchema: schemaObject.optional(),
  standard: z.record(z.string(), z.json()).refine((value) => Object.keys(value).length > 0),
});

export const suiteSchema = z.strictObject({
  version: z.literal(1),
  skills: z.array(repositoryPath).max(8192).optional(),
  cases: z
    .array(scenarioSchema)
    .max(128)
    .refine(
      (cases) => new Set(cases.map((item) => item.id)).size === cases.length,
      "Case IDs must be unique",
    ),
});
export type SmokeSuite = z.infer<typeof suiteSchema>;
export type Scenario = z.infer<typeof scenarioSchema>;
export type Json = z.infer<ReturnType<typeof z.json>>;
