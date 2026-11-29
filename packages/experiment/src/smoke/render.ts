import { stat } from "node:fs/promises";
import path from "node:path";
import { discoverSuite, readSuite } from "./discover";

export async function renderSmokeSuite(file: string) {
  try {
    const absolute = path.resolve(file);
    return {
      suite: (await stat(absolute)).isDirectory()
        ? await discoverSuite(absolute)
        : await readSuite(absolute),
    };
  } catch (error) {
    return { problem: error instanceof Error ? error.message : "Cannot read suite: " + file };
  }
}
