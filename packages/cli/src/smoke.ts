import { parseArgs } from "node:util";
import {
  addSmokeCase,
  uncoveredSkills,
  renderSmokeSuite,
  smokeFromFiles,
  type SmokeReport,
} from "@agent-evals/experiment";
import { failed, succeeded } from "./outcome";

function markdownCell(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll(/[^\S ]/g, " ")
    .replaceAll(/([\\|`*_\[\]()!@#])/g, "\\$1");
}

function fileLink(file: string) {
  const label = markdownCell(file);
  const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, CANDIDATE_SHA } = process.env;
  if (!GITHUB_SERVER_URL || !GITHUB_REPOSITORY || !CANDIDATE_SHA) return label;
  const encoded = file
    .split("/")
    .map((part) => encodeURIComponent(part).replaceAll("(", "%28").replaceAll(")", "%29"))
    .join("/");
  return `[${label}](${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/blob/${CANDIDATE_SHA}/${encoded})`;
}

function markdown(report: SmokeReport) {
  const { usage } = report;
  const verdict = report.failed
    ? "Failed standard"
    : report.incomplete
      ? "Incomplete"
      : report.cases.length
        ? "Completed"
        : "No affected cases";
  const lines = [
    `## Prompt smoke report: ${verdict}`,
    "",
    `${report.cases.length} selected. Model: ${markdownCell(report.provider)}/${markdownCell(report.model)}. Gate: ${report.blocking ? "blocking" : "advisory"}.`,
    `${usage.calls} calls. ${usage.inputTokens} input tokens, ${usage.outputTokens} output tokens. Estimated cost: $${usage.estimatedUsd.toFixed(5)}. Reserved for unknown usage: $${usage.unsettledUsd.toFixed(5)}. ${usage.seconds.toFixed(1)} seconds.`,
  ];
  for (const file of report.uncovered)
    lines.push("", "Changed skill without a case: " + fileLink(file));
  if (report.cases.length)
    lines.push(
      "",
      "| Case and standard | Selection | Base | Candidate | Result |",
      "| --- | --- | --- | --- | --- |",
    );
  for (const row of report.cases) {
    const files = [...new Set([row.source, row.definition])].filter((file): file is string =>
      Boolean(file),
    );
    const links = files.length ? " (" + files.map(fileLink).join(", ") + ")" : "";
    lines.push(
      `| ${markdownCell(row.id)}: ${markdownCell(row.description)}${links} | ${markdownCell(row.reason)} | ${row.base.map(markdownCell).join(", ") || "none"} | ${row.candidate.map(markdownCell).join(", ") || "none"} | ${row.status} |`,
    );
  }
  return lines.join("\n") + "\n";
}

export async function smokeCommand(args: readonly string[]) {
  try {
    if (args[0] === "add") {
      const { values, positionals } = parseArgs({
        args: args.slice(1),
        allowPositionals: true,
        options: { "new-skill": { type: "boolean", default: false } },
      });
      const [folder, id] = positionals;
      if (!folder || !id || positionals.length !== 2)
        return failed("Usage: agent-evals smoke add FOLDER CASE-ID [--new-skill]");
      const result = await addSmokeCase({
        directory: process.cwd(),
        folder,
        id,
        newSkill: values["new-skill"],
      });
      return result.created
        ? succeeded(
            "Created " +
              result.created.join(", ") +
              ". Edit the example and run agent-evals smoke list.\n",
          )
        : failed(result.problem);
    }
    if (args[0] === "list") {
      if (args.length > 2) return failed("Usage: agent-evals smoke list [SUITE]");
      const result = await renderSmokeSuite(args[1] ?? ".");
      if (!result.suite) return failed(result.problem);
      const lines = result.suite.cases.map((item) =>
        [item.id, item.description, item.source, item.definition].filter(Boolean).join(" | "),
      );
      return succeeded(
        [
          result.suite.cases.length + " registered cases",
          ...lines,
          ...uncoveredSkills(result.suite).map((file) => "No case: " + file),
        ].join("\n") + "\n",
      );
    }
    if (args[0] === "render") {
      const [, file] = args;
      if (!file || args.length !== 2) return failed("Usage: agent-evals smoke render SUITE");
      const rendered = await renderSmokeSuite(file);
      return rendered.suite
        ? succeeded(JSON.stringify(rendered.suite) + "\n")
        : failed(rendered.problem);
    }
    const { values, positionals } = parseArgs({
      args: [...args],
      allowPositionals: true,
      options: {
        base: { type: "string" },
        changed: { type: "string" },
        manifest: { type: "string" },
        format: { type: "string", default: "markdown" },
      },
    });
    const [candidate] = positionals;
    if (
      !candidate ||
      positionals.length !== 1 ||
      !["markdown", "json"].includes(values.format ?? "")
    )
      return failed(
        "Usage: agent-evals smoke SUITE.json [--base BASE.json] [--changed PATHS.json] [--format json|markdown]",
      );
    const response = await smokeFromFiles({
      candidate,
      base: values.base,
      changed: values.changed,
      manifest: values.manifest,
      settings: process.env.AGENT_EVALS_SETTINGS || "{}",
    });
    if (!response.result) return failed(response.problem);
    const report = response.result;
    const output =
      values.format === "json" ? JSON.stringify(report, null, 2) + "\n" : markdown(report);
    const result = succeeded(output);
    return report.blocking && (report.failed || report.incomplete)
      ? { ...result, exitCode: 1 as const }
      : result;
  } catch (error) {
    if (args[0] === "add" && error instanceof Error) return failed(error.message);
    return failed("Smoke run incomplete. Check the arguments, JSON input files and settings.");
  }
}
