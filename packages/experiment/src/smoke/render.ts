import path from "node:path";
import { pathToFileURL } from "node:url";
import { suiteSchema } from "./suite";

export async function renderSmokeSuite(file: string) {
  const absolute = path.resolve(file);
  const source: unknown = absolute.endsWith(".json")
    ? await Bun.file(absolute).json()
    : (await import(pathToFileURL(absolute).href)).default;
  const checked = suiteSchema.safeParse(source);
  if (!checked.success)
    return {
      problem: checked.error.issues
        .map((issue) => issue.path.join(".") + ": " + issue.message)
        .join("\n"),
    } as const;
  return { suite: checked.data } as const;
}
