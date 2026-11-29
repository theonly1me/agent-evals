# Check a product prompt

A suite describes the behavior a product expects from its prompts. Run it once to benchmark a model. Add a base suite to check a change.

## Define a case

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

Install the CLI version that includes the smoke command. Set `OPENAI_API_KEY` in the model process. A module can run arbitrary product code, so render it in a separate process without credentials.

```sh
agent-evals smoke render evals/prompts.json > candidate.json
agent-evals smoke candidate.json --format json
```

Run the same command with `--base base.json --changed paths.json` for a paired check. The paths file is a JSON array of changed filenames. Omit it to run all cases. The existing `freeze`, `run`, and `compare` commands support repeated experiments and statistical reports.

## Run in GitHub Actions

1. Trigger the workflow on `pull_request`. Cancel superseded runs for the same pull request.
2. In separate read-only jobs, check out the base and head commits without persisted Git credentials.
3. Install the product dependencies that its prompt builders need.
4. Run the `smoke/render` Action on each revision. Pass the suite path as `suite`.
5. Upload the returned `file` as a short-lived artifact named for its revision.
6. Download both artifacts into a fresh job. Give this job a 25-minute timeout.
7. Run the `smoke` Action with the two suite files and the model credential. Pin both Actions to the same commit.
8. Give the report job `pull-requests: write` to update the PR comment. The job summary also contains the report.

The following step assumes the two artifacts contain a file named `suite.json`. Replace `REVISION` with the reviewed commit.

```yaml
- uses: theonly1me/agent-evals/smoke@REVISION
  env:
    OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
  with:
    base: base/suite.json
    candidate: candidate/suite.json
    settings: '{"model":"gpt-6-luna","selector":"decisions","blocking":false}'
```

Use `allow-missing: "true"` in the base render job when introducing a suite. Never run product code in the job with credentials. On forks, GitHub usually withholds model credentials. The report marks affected cases incomplete.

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

For Anthropic, set `ANTHROPIC_API_KEY` or configure a GitHub workload identity with `id-token: write`. Set the Anthropic federation rule and organization IDs in the model job. Supply a service account ID or workspace ID when your rule requires one. The runner can read a configured identity token file or request a GitHub identity token. [Anthropic setup](https://platform.claude.com/docs/en/manage-claude/wif-providers/github-actions)

A regression requires two base passes and two candidate failures on the same standard. Both revisions failing indicates an existing failure. A mixed confirmation is inconclusive. New cases report their own outcomes. A changed fixture, changed standard, or removed case requires review. A provider failure, timeout, or budget limit leaves the result incomplete. A small sample measures the cases that ran. Use a larger experiment to estimate the effect across tasks.
