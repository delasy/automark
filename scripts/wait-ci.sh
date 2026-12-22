#!/usr/bin/env bash
set -uo pipefail
. "$(dirname "$0")/factory-name.sh" || exit 2

[ "$#" -ge 1 ] || { echo "usage: wait-ci.sh {name} [pr-number]" >&2; exit 2; }
name=$1
require_name "$name"
here=$(cd "$(dirname "$0")" && pwd)
root=$(git rev-parse --show-toplevel)
pr=${2:-$("$here/state.sh" "$name" get '.pr.number // empty' 2>/dev/null)}
[ -n "$pr" ] || { echo "CI error: no PR number in run.json"; exit 2; }
POLL=60
SETTLE=60
REGISTER_LIMIT=900
LIMIT=10800
DRAFT_MARK='[draft] '

required=$(for f in "$root"/.github/workflows/*.y*ml; do
  awk '
    /^name:/ && n == "" { v = $0; sub(/^name:[ \t]*/, "", v); gsub(/["\047]/, "", v); n = v }
    /^on:.*pull_request/ { seen = 1 }
    /^on:/ { on = 1; next }
    on && /^[^ \t#]/ { on = 0 }
    on && /^  pull_request/ { pr = 1; seen = 1; next }
    on && pr && /^  [^ \t]/ { pr = 0 }
    on && pr && /^    paths:/ { paths = 1 }
    END { if (seen && !paths) print n }
  ' "$f"
done)

start=$(date +%s)
info=$(gh pr view "$pr" --json headRefOid,isDraft 2>/dev/null) || { echo "CI error: cannot read PR #$pr"; exit 2; }
head=$(jq -r .headRefOid <<<"$info")
[ "$(jq -r .isDraft <<<"$info")" != true ] || { echo "CI error: PR #$pr is a draft"; exit 2; }
since=$(gh api "repos/{owner}/{repo}/issues/$pr/events" --paginate \
  --jq '.[] | select(.event == "ready_for_review") | .created_at' 2>/dev/null | sort | tail -1) \
  || { echo "CI error: cannot read PR #$pr events"; exit 2; }
ready_at=0
[ -z "$since" ] || ready_at=$(jq -rn --arg t "$since" '$t | fromdateiso8601')
out="$root/.factory/$name/logs/ci-${head:0:7}.json"
mkdir -p "$(dirname "$out")"

while :; do
  now=$(date +%s)
  elapsed=$((now - start))
  [ "$elapsed" -lt "$LIMIT" ] || { echo "CI timeout: still running after $((LIMIT / 60)) min — head ${head:0:7}"; exit 2; }
  runs=$(gh run list --commit "$head" --event pull_request --limit 50 \
    --json databaseId,workflowName,status,conclusion,url,createdAt,displayTitle 2>/dev/null) || { sleep "$POLL"; continue; }
  runs=$(jq --arg since "$since" --arg mark "$DRAFT_MARK" 'map(select(.createdAt >= $since and ((.displayTitle // "") | startswith($mark) | not)))
    | group_by(.workflowName)
    | map(max_by([(if .conclusion == "skipped" then 0 elif .conclusion == "cancelled" then 1 else 2 end), .databaseId]))' <<<"$runs")
  missing=$(while IFS= read -r w; do
    [ -n "$w" ] && ! jq -e --arg w "$w" 'any(.workflowName == $w)' <<<"$runs" >/dev/null && echo "$w"
  done <<<"$required")
  if [ -n "$missing" ] && [ "$elapsed" -lt "$REGISTER_LIMIT" ]; then sleep "$POLL"; continue; fi
  if jq -e 'length == 0 or any(.status != "completed")' <<<"$runs" >/dev/null; then sleep "$POLL"; continue; fi
  if [ "$now" -lt $((ready_at + SETTLE)) ]; then sleep "$POLL"; continue; fi
  break
done

printf '%s\n' "$runs" >"$out"
failed=$(jq -r '.[] | select(.conclusion != "success" and .conclusion != "skipped" and .conclusion != "neutral") | .databaseId' <<<"$runs")
if [ -z "$failed" ] && [ -z "$missing" ]; then
  echo "CI pass: $(jq -r 'map(.workflowName) | join(", ")' <<<"$runs") — head ${head:0:7}"
  exit 0
fi
jobs=$(for id in $failed; do
  # shellcheck disable=SC2016 # jq variables
  gh run view "$id" --json workflowName,jobs \
    --jq '.workflowName as $w | .jobs[] | select(.conclusion != "success" and .conclusion != "skipped") | "\($w)/\(.name)"' 2>/dev/null
done | paste -sd, -)
[ -n "$missing" ] && jobs="${jobs:+$jobs, }never started: $(paste -sd, - <<<"$missing")"
echo "CI fail: $jobs — runs: $(paste -sd, - <<<"$failed") — head ${head:0:7}"
exit 1
