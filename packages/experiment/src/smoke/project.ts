import { lstat, realpath } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { repositoryPath } from "./suite";

const configuration = z.strictObject({
  roots: z.array(repositoryPath).default(["skills", "evals"]),
  suites: z.array(repositoryPath).default([]),
});

export async function projectFile(options: { root: string; name: string }) {
  if (!repositoryPath.safeParse(options.name).success)
    throw new Error("Invalid repository path: " + options.name);
  const target = path.join(options.root, options.name);
  let current = options.root;
  for (const part of options.name.split("/")) {
    current = path.join(current, part);
    const entry = await lstat(current).catch((error: unknown) => {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
      throw error;
    });
    if (!entry) break;
    if (entry.isSymbolicLink())
      throw new Error("Use a repository file instead of a symbolic link: " + options.name);
  }
  return target;
}

export async function smokeProject(directory: string) {
  const root = await realpath(directory);
  const file = Bun.file(await projectFile({ root, name: "agent-evals.json" }));
  const config = configuration.parse((await file.exists()) ? await file.json() : {});
  return { root, ...config };
}
