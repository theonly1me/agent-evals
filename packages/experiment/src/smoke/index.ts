import { z } from "zod";
import { runBudget } from "./budget";
import { executor } from "./generate";
import { runSmoke } from "./run";
import { selector } from "./select";
import { settingsSchema } from "./settings";
import { suiteSchema } from "./suite";

async function data(file: string): Promise<unknown> {
  const source = Bun.file(file);
  if (source.size > 4000000) throw new Error("File exceeds the smoke input limit");
  return source.json();
}

export async function smokeFromFiles(options: {
  candidate: string;
  base?: string;
  changed?: string;
  settings: string;
  manifest?: string;
}) {
  const settings = settingsSchema.safeParse(JSON.parse(options.settings));
  if (!settings.success)
    return {
      problem: "Invalid smoke settings. Check provider, prices, limits and gate mode.",
    } as const;
  const candidate = suiteSchema.safeParse(await data(options.candidate));
  const base = options.base ? suiteSchema.safeParse(await data(options.base)) : undefined;
  const changed = options.changed
    ? z.array(z.string().max(4096)).safeParse(await data(options.changed))
    : undefined;
  if (!candidate.success || (base && !base.success) || (changed && !changed.success))
    return {
      problem:
        "Invalid suite or changed paths. Check the version, case IDs, required fields and file limits.",
    } as const;
  const budget = runBudget(settings.data);
  const execute = executor({ settings: settings.data, budget });
  const result = await runSmoke({
    base: base?.data,
    candidate: candidate.data,
    changed: changed?.data ?? null,
    execute,
    manifest: options.manifest,
    select: selector({ settings: settings.data, budget, execute }),
    caseMilliseconds: Math.ceil(settings.data.caseSeconds * 1000),
  });
  return {
    result: {
      ...result,
      usage: budget.summary(),
      model: settings.data.model,
      provider: settings.data.provider,
      blocking: settings.data.blocking,
    },
  } as const;
}

export type SmokeReport = NonNullable<Awaited<ReturnType<typeof smokeFromFiles>>["result"]>;
