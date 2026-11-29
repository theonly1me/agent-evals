set -euo pipefail
directory="$(mktemp -d "$RUNNER_TEMP/agent-evals.XXXXXX")"
report="$directory/report.md"
paths="$directory/paths.json"
echo "report=$report" >> "$GITHUB_OUTPUT"
arguments=(smoke "$CANDIDATE_SUITE" --base "$BASE_SUITE")
if [[ -n "${PR_NUMBER:-}" ]]; then
  echo "Commit: \`$PR_HEAD\`" > "$report"
  if [[ -n "${BASE_SHA:-}" && -n "${CANDIDATE_SHA:-}" ]]; then
    echo "Base: \`$BASE_SHA\`. Candidate: \`$CANDIDATE_SHA\`." >> "$report"
  fi
  count="${FILE_COUNT:-}"
  if [[ -z "$count" ]]; then
    count="$(gh api "repos/$GITHUB_REPOSITORY/pulls/$PR_NUMBER" --jq .changed_files || true)"
  fi
  if gh api --paginate --slurp "repos/$GITHUB_REPOSITORY/pulls/$PR_NUMBER/files?per_page=100" > "$directory/pages.json" &&
    jq -e --argjson count "${count:-null}" 'add | length == $count' "$directory/pages.json" > /dev/null; then
    jq '[.[][] | .filename, (.previous_filename // empty)] | unique' "$directory/pages.json" > "$paths"
    arguments+=(--changed "$paths")
  else
    echo "The file list was incomplete. Checking all cases." >> "$report"
  fi
fi
status=0
bun "$GITHUB_ACTION_PATH/../packages/cli/src/main.ts" "${arguments[@]}" >> "$report" || status=$?
if ! grep -q '^## Prompt smoke report:' "$report"; then
  echo "## Prompt smoke report: Incomplete" >> "$report"
  echo "The runner could not read the suites or settings." >> "$report"
fi
cat "$report" >> "$GITHUB_STEP_SUMMARY"
if [[ "${POST_COMMENT:-true}" == true && -n "${PR_NUMBER:-}" ]]; then
  bash "$GITHUB_ACTION_PATH/comment.sh" "$report" || echo "The PR comment could not be updated. See the job summary." >> "$GITHUB_STEP_SUMMARY"
fi
exit "$status"
