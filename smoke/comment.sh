set -euo pipefail
marker='<!-- agent-evals-prompt-smoke -->'
repo="repos/$GITHUB_REPOSITORY"
if [[ "$(gh api "$repo/pulls/$PR_NUMBER" --jq .head.sha)" != "$PR_HEAD" ]]; then
  exit 0
fi
body="$(mktemp "$RUNNER_TEMP/agent-evals-comment.XXXXXX")"
{ echo "$marker"; cat "$1"; } > "$body"
if [[ $(wc -c < "$body") -gt 60000 ]]; then
  echo "$marker" > "$body"
  echo "The full prompt smoke report is in the [job summary]($GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID)." >> "$body"
fi
existing="$(gh api --paginate --slurp "$repo/issues/$PR_NUMBER/comments?per_page=100" | jq -r --arg marker "$marker" '[.[][] | select(.user.login == "github-actions[bot]" and (.body | startswith($marker))) | .id] | first // empty')"
if [[ -n "$existing" ]]; then
  gh api --method PATCH "$repo/issues/comments/$existing" --field "body=@$body" > /dev/null
else
  gh api --method POST "$repo/issues/$PR_NUMBER/comments" --field "body=@$body" > /dev/null
fi
