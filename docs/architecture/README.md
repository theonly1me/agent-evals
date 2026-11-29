# Architecture

The smoke runner renders a product suite, selects cases, calls the provider, and grades each response against its standard. The CLI formats the case report. A separate statistical comparison turns run records into a verdict across tasks. A run record is the result of one run of one arm on one task. The records come from the runner or from the result files of another harness.

```mermaid
flowchart LR
  Files["result files: Harbor, Inspect AI, promptfoo, JSONL"] --> Importers["importers"]
  Importers --> Records["run records"]
  Experiment["experiment: freeze, schedule, run, grade"] --> Records
  Records --> Verdict["verdict: match tasks, interval, test, power"]
  Records --> Audit["audit: balance, failures, versions"]
  Verdict --> Report["report: text, Markdown, HTML, JSON"]
  Audit --> Report
  Report --> Cli["cli"]
  Suite["skill examples or product suite"] --> Smoke["experiment: render, select, call, grade"]
  Smoke --> Cli
  Cli --> PR["PR report or local output"]
```

## Packages

| Package                   | Purpose                                                      | May depend on                                             |
| ------------------------- | ------------------------------------------------------------ | --------------------------------------------------------- |
| `@agent-evals/statistics` | Numeric methods on plain numbers.                            | nothing                                                   |
| `@agent-evals/records`    | The run record schema.                                       | nothing                                                   |
| `@agent-evals/importers`  | Reads the result files of other harnesses.                   | `records`                                                 |
| `@agent-evals/audit`      | Checks if the records support a fair comparison.             | `records`                                                 |
| `@agent-evals/verdict`    | The comparison of two arms, the verdict, and the power plan. | `statistics`, `records`                                   |
| `@agent-evals/report`     | Builds and renders the report.                               | `statistics`, `records`, `audit`, `verdict`               |
| `@agent-evals/experiment` | Runs frozen experiments and evaluates prompt standards.      | `statistics`, `records`, `verdict`                        |
| `@agent-evals/cli`        | The `agent-evals` command.                                   | `records`, `importers`, `verdict`, `report`, `experiment` |

`tooling/src/boundaries/packages.ts` holds this graph, and `bun run lint` checks every import against it.

## Rules that keep a result true

- **The task is the unit.** Repeats of one task are not independent evidence, so each task gives one difference.
- **A failed run has no score.** An infrastructure failure never becomes a 0.
- **The same records give the same report.** Each method takes its seed as input.
