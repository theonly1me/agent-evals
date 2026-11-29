import { isDeepStrictEqual } from "node:util";
import { uncoveredSkills } from "./author";
import { meets } from "./standard";
import type { Scenario, SmokeSuite } from "./suite";

type Observation = { value: unknown } | { problem: string };
export type Execute = (options: {
  scenario: Scenario;
  signal: AbortSignal;
}) => Promise<Observation>;
export type Select = (options: {
  paths: readonly string[];
  cases: readonly Scenario[];
}) => Promise<readonly string[]>;
type Status =
  | "pass"
  | "failure"
  | "regression"
  | "existing-failure"
  | "inconsistent"
  | "incomplete"
  | "new-pass"
  | "new-failure";
type CaseResult = {
  id: string;
  description: string;
  reason: string;
  status: Status;
  definition?: string;
  source?: string;
  base: string[];
  candidate: string[];
};
type Options = {
  base?: SmokeSuite;
  candidate: SmokeSuite;
  changed: readonly string[] | null;
  execute: Execute;
  select?: Select;
  manifest?: string;
  caseMilliseconds?: number;
};

function matches(options: { paths: readonly string[]; patterns: readonly string[] }) {
  return options.patterns.some((pattern) =>
    options.paths.some((path) => new Bun.Glob(pattern).match(path)),
  );
}

async function selection(options: Options) {
  const paths = options.changed;
  const previous = new Map(options.base?.cases.map((scenario) => [scenario.id, scenario]));
  const current = new Map(options.candidate.cases.map((scenario) => [scenario.id, scenario]));
  const reasons = new Map<string, string>();
  const indirect: Scenario[] = [];
  for (const id of new Set([...previous.keys(), ...current.keys()])) {
    const old = previous.get(id);
    const next = current.get(id);
    const versions = [old, next].filter((entry): entry is Scenario => entry !== undefined);
    if (paths === null) reasons.set(id, "all cases");
    else if (!old || !next || !isDeepStrictEqual(old, next)) reasons.set(id, "case changed");
    else if (options.manifest && paths.includes(options.manifest)) reasons.set(id, "suite changed");
    else if (matches({ paths, patterns: versions.flatMap((s) => s.watch) }))
      reasons.set(id, "watched path");
    else if (next && matches({ paths, patterns: versions.flatMap((s) => s.related) }))
      indirect.push(next);
  }
  if (indirect.length && paths) {
    let selected = indirect.map((item) => item.id);
    let reason = "related path";
    if (options.select) {
      try {
        const ids = await options.select({ paths, cases: indirect });
        if (ids.some((id) => !selected.includes(id))) throw new Error("Unknown scenario");
        selected = [...ids];
        reason = "model selection";
      } catch {
        reason = "selector unavailable, ran related cases";
      }
    }
    for (const id of selected) reasons.set(id, reason);
  }
  return { previous, current, reasons };
}

async function check(options: {
  scenario: Scenario;
  standard: Scenario["standard"];
  execute: Execute;
  signal: AbortSignal;
}): Promise<string> {
  if (options.signal.aborted) return "incomplete: case deadline";
  const response = await options.execute(options);
  if ("problem" in response) return `incomplete: ${response.problem}`;
  return meets({ expected: options.standard, actual: response.value }) ? "pass" : "fail";
}

export async function runSmoke(options: Options) {
  const selected = await selection(options);
  const cases: CaseResult[] = [];
  for (const [id, reason] of selected.reasons) {
    const old = selected.previous.get(id);
    const next = selected.current.get(id);
    const description = (old ?? next)?.description ?? id;
    const row: CaseResult = {
      id,
      description,
      reason,
      status: "incomplete",
      ...(next?.definition && { definition: next.definition }),
      ...(next?.source && { source: next.source }),
      base: [],
      candidate: [],
    };
    cases.push(row);
    if (!next) {
      row.reason = "case removed";
      continue;
    }
    if (old && old.input !== next.input) {
      row.reason = "fixture changed, review required";
      continue;
    }
    if (old && !isDeepStrictEqual(old.standard, next.standard)) {
      row.reason = "standard changed, review required";
      continue;
    }
    const signal = AbortSignal.timeout(options.caseMilliseconds ?? 180000);
    const observe = (scenario: Scenario) =>
      check({
        scenario,
        standard: old?.standard ?? next.standard,
        execute: options.execute,
        signal,
      });
    if (old) row.base.push(await observe(old));
    row.candidate.push(await observe(next));
    const [before] = row.base;
    const [after] = row.candidate;
    if ([before, after].some((result) => result?.startsWith("incomplete"))) continue;
    if (!old) {
      if (options.base) row.status = after === "pass" ? "new-pass" : "new-failure";
      else row.status = after === "pass" ? "pass" : "failure";
    } else if (after === "pass") row.status = "pass";
    else if (before === "fail") row.status = "existing-failure";
    else {
      row.base.push(await observe(old));
      row.candidate.push(await observe(next));
      if ([...row.base, ...row.candidate].some((result) => result.startsWith("incomplete")))
        continue;
      row.status =
        row.base[1] === "pass" && row.candidate[1] === "fail" ? "regression" : "inconsistent";
    }
  }
  const incomplete = cases.some(
    (row) => row.status === "incomplete" || row.status === "inconsistent",
  );
  const failed = cases.some((row) => row.status === "regression" || row.status === "failure");
  const changed = new Set(options.changed);
  const uncovered = uncoveredSkills(options.candidate).filter((skill) => changed.has(skill));
  return { cases, uncovered, incomplete: incomplete || uncovered.length > 0, failed };
}
