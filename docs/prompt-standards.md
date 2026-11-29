# Check a product prompt

A suite describes the behavior a product expects from its prompts. Run it once to benchmark a model. Add a base suite to check a change.

## Add a case

Run these commands from the root of the product repository with a CLI that includes `smoke add`. To use the source revision, run `bun install --frozen-lockfile` in the framework checkout first. From the product, use `bun run /path/to/agent-evals/packages/cli/src/main.ts` in place of `agent-evals`.

```sh
agent-evals smoke add skills/shipping destination-code --new-skill
agent-evals smoke add skills/shipping overseas-destination
agent-evals smoke list
```

The first command creates `skills/shipping/SKILL.md` and `destination-code.eval.json`. The second creates another case using the same skill. Edit the generated example to match an actual requirement. Give each case a unique filename. The filename before `.eval.json` becomes its stable ID.

A case beside a skill can contain just the description, input, and expected response:

```json
{
  "description": "Return the destination code without extra words.",
  "input": "The destination code is LIL.",
  "standard": { "text": "LIL" }
}
```

The renderer reads the adjacent `SKILL.md` as the prompt. It watches both files. For a standalone case under `evals/`, supply `prompt` in the case. Use `watch` for other files that directly affect the behavior.

By default, discovery searches `skills/` and `evals/` recursively. To use other folders or production prompt builders, add `agent-evals.json` at the repository root:

```json
{
  "roots": ["skills", "evals"],
  "suites": ["src/prompts/evals.ts"]
}
```

Each path is relative to the repository root. The `roots` setting replaces the default folders. The optional `suites` list loads existing suite files. New examples under a root need no registration. Run authoring, listing, and rendering without provider credentials because suite modules execute product code.

## Use a suite file

Save this file as `evals/prompts.json`. A JavaScript or TypeScript module can also export the suite as its default export. Use a module to call a production prompt builder with synthetic input.

```json
{
  "version": 1,
  "cases": [
    {
      "id": "delivery-label",
      "description": "Return the destination code without extra words.",
      "watch": ["prompts/delivery/**"],
      "related": ["src/shipping/**"],
      "prompt": "Return only the destination code from the shipment.",
      "input": "The destination code is LIL.",
      "standard": { "text": "LIL" }
    }
  ]
}
```

Each case has one stable ID. `watch` names the files that require the case. `related` names paths where the configured selector can choose the case. With path selection, all matching related cases run. An unrelated change makes zero model calls.

The runner compares a standard with the response. Object fields match by name. Arrays match in order and length. Use `$includes` to require listed items in any order. Use `$length: [minimum, maximum]` for an array, or `$contains` for case-insensitive text.

Check `text` for a plain response. For structured output, provide an object JSON Schema in `outputSchema` and check `data`. For simulated tools, supply a `tools` array. Each entry has a `name`, a `description`, and an object JSON Schema in `schema`. Check the requested `calls` by tool `name` and `input`. The runner records requests without executing tools.

## Run it once

Use a CLI revision with the smoke command. In a credential-free process, render the repository directory or an explicit suite file:

```sh
agent-evals smoke render . > candidate.json
```

In the model process, set the configured provider credential and run:

```sh
agent-evals smoke candidate.json --format json
```

Add `--base base.json --changed paths.json` for a paired check. The paths file is a JSON array of changed filenames. Omit it to run every case. Use a frozen experiment to measure a difference across tasks.

## Run in GitHub Actions

Copy the [starter workflow](../examples/prompt-standards/prompt-evals.yml) to `.github/workflows/prompt-evals.yml` in the product repository. Use the same caller for new cases. Store the provider key in a GitHub Actions secret.

```yaml
name: Prompt evals
on: pull_request

permissions:
  contents: read
  pull-requests: write

jobs:
  prompts:
    uses: theonly1me/agent-evals/.github/workflows/prompt-evals.yml@c0b3830f6397ae8a6b1fbc0e54c15e4446ce0fdd
    secrets:
      OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
```

The workflow renders the base and proposed merge on separate runners. A fresh job receives the rendered JSON, calls the model, and updates one PR comment. GitHub can withhold credentials or comment access on forks. The job summary still shows the result. For a changed skill in a configured root without a matching case, the report names the skill and marks coverage incomplete.

The caller accepts these optional inputs:

- `suite` selects a directory or a single suite file. The default is the repository root.
- `settings` accepts the JSON settings below. For example, `'{"selector":"decisions","blocking":true}'` enables model selection and a blocking gate.
- `environment` selects a GitHub environment for the model job.
- `comment: false` keeps the report in the job summary.

If product prompt builders need dependencies, commit their setup commands to `.github/agent-evals-prepare.sh`. The workflow runs that script from the product root only during rendering. Data-only cases need no setup script.

To use Anthropic, map the `ANTHROPIC_API_KEY` secret or configure federation. For another provider, map its secret to `MODEL_API_KEY` and set `keyEnv` to that name. Custom workflows can still use the separate `smoke/render` and `smoke` Actions.

## Configure the model and limits

The Action accepts JSON in `settings`. The local CLI reads the same JSON from `AGENT_EVALS_SETTINGS`.

| Setting                                     | Behavior                                                                                                                                  |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `provider`, `model`                         | Default to `openai` and `gpt-6-luna`. Also support `anthropic` and `openai-compatible`.                                                   |
| `keyEnv`, `baseURL`                         | Name a credential variable. Set an endpoint URL for a compatible provider.                                                                |
| `selector`                                  | Use `paths`, OpenAI `decisions`, or the configured `model` for related paths. Selection cannot remove a direct match.                     |
| `price`                                     | Set `input` and `output` USD per million tokens. Luna and Terra include standard OpenAI rates. Other models require explicit upper rates. |
| `maxCostUsd`, `maxCalls`                    | Default to $0.10 and 16 calls per run, including selection and confirmations.                                                             |
| `minutes`, `caseSeconds`, `maxOutputTokens` | Default to 20 minutes per run, 180 seconds per case, and 1024 output tokens per call.                                                     |
| `blocking`                                  | Defaults to false. A repository can enable it and make the job a required status check.                                                   |

For Anthropic, set `ANTHROPIC_API_KEY` or configure a GitHub workload identity with `id-token: write`. Set the repository or environment variables `ANTHROPIC_FEDERATION_RULE_ID` and `ANTHROPIC_ORGANIZATION_ID` for the shared workflow. Supply a service account ID or workspace ID when your rule requires one. The runner can read a configured identity token file or request a GitHub identity token. [Anthropic setup](https://platform.claude.com/docs/en/manage-claude/wif-providers/github-actions)

A regression requires two base passes and two candidate failures on the same standard. Both revisions failing indicates an existing failure. A mixed confirmation is inconclusive. New cases report their own outcomes. A changed fixture, changed standard, or removed case requires review. A provider failure, timeout, or budget limit leaves the result incomplete. A small sample measures the cases that ran. Use a larger experiment to estimate the effect across tasks.

In a paired check, new cases report `new-pass` or `new-failure`. A blocking gate fails on a confirmed regression or incomplete coverage. A new or existing failure still appears in the report. A one-off blocking benchmark fails for a case that misses its standard.
