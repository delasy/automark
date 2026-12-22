#!/usr/bin/env bash
set -uo pipefail
. "$(dirname "$0")/factory-name.sh" || exit 2

[ "$#" -eq 1 ] || [ "$#" -eq 2 ] || { echo "usage: wait-deploy.sh {name} [merge-sha]" >&2; exit 2; }
name=$1
require_name "$name"
here=$(cd "$(dirname "$0")" && pwd)
if [ "$#" -eq 2 ]; then
  why="$2 is not a commit"
  git fetch --quiet origin main 2>/dev/null || why="git fetch origin main failed, and $2 is not a local commit"
  sha=$(git rev-parse --verify --quiet "$2^{commit}") || { echo "DEPLOY error: $why"; exit 2; }
else
  sha=$("$here/state.sh" "$name" get '.merge_sha // empty' 2>/dev/null)
  [ -n "$sha" ] || { echo "DEPLOY error: no merge_sha in run.json; pass the merge sha"; exit 2; }
fi
POLL=45
REGISTER_LIMIT=600
LIMIT=5400

record() { "$here/state.sh" "$name" set .deploy "$(jq -n --arg s "$1" --arg u "$2" --arg l "$3" '{status: $s, url: $u, line: $l}')" >/dev/null 2>&1 || true; }

successor() {
  local list id head
  list=$(gh run list --branch main --event push --workflow "$1" --limit 20 \
    --json databaseId,workflowName,status,conclusion,url,headSha 2>/dev/null) || return 1
  git fetch --quiet origin main 2>/dev/null
  while IFS=$'\t' read -r id head; do
    git merge-base --is-ancestor "$sha" "$head" 2>/dev/null \
      && { jq -c --argjson i "$id" '.[] | select(.databaseId == $i)' <<<"$list"; return 0; }
  done < <(jq -r --argjson c "$2" 'map(select(.databaseId > $c and .conclusion != "cancelled")) | sort_by(.databaseId)[] | "\(.databaseId)\t\(.headSha)"' <<<"$list")
  return 1
}

start=$(date +%s)
restarted=0 orphan=""
while :; do
  elapsed=$(($(date +%s) - start))
  if [ "$elapsed" -ge "$LIMIT" ]; then
    line="DEPLOY timeout: runs for ${sha:0:7} still going after $((LIMIT / 60)) min${via:+ (via $via)}"
    record timeout "" "$line"; echo "$line"; exit 2
  fi
  runs=$(gh run list --branch main --event push --commit "$sha" --limit 20 \
    --json databaseId,workflowName,status,conclusion,url 2>/dev/null) || { sleep "$POLL"; continue; }
  runs=$(jq 'group_by(.workflowName) | map(max_by(.databaseId))' <<<"$runs")
  if jq -e 'length == 0' <<<"$runs" >/dev/null; then
    if [ "$elapsed" -ge "$REGISTER_LIMIT" ]; then
      line="DEPLOY error: no push run for ${sha:0:7} after $((REGISTER_LIMIT / 60)) min"
      record error "" "$line"; echo "$line"; exit 2
    fi
    sleep "$POLL"; continue
  fi
  pending=0 via=""
  while IFS=$'\t' read -r wf id; do
    if next=$(successor "$wf" "$id"); then
      runs=$(jq --argjson n "$next" 'map(if .workflowName == $n.workflowName then $n else . end)' <<<"$runs")
      via=$(jq -r '.headSha[:7]' <<<"$next")
      [ "$restarted" = 1 ] || { restarted=1; start=$(date +%s); }
    else
      orphan=${orphan:-$(date +%s)}
      [ $(($(date +%s) - orphan)) -ge "$REGISTER_LIMIT" ] || pending=1
    fi
  done < <(jq -r '.[] | select(.conclusion == "cancelled") | "\(.workflowName)\t\(.databaseId)"' <<<"$runs")
  { [ "$pending" = 1 ] || jq -e 'any(.status != "completed")' <<<"$runs" >/dev/null; } && { sleep "$POLL"; continue; }
  break
done

bad=$(jq -r '[.[] | select(.conclusion != "success" and .conclusion != "skipped" and .conclusion != "neutral")] | first // empty | "\(.workflowName) — \(.url)"' <<<"$runs")
if [ -n "$bad" ]; then
  line="DEPLOY fail: $bad${via:+ (via $via)}"
  record fail "${bad##* — }" "$line"; echo "$line"; exit 1
fi
url=$(jq -r '(map(select(.workflowName | test("deploy"; "i"))) + .) | first | .url' <<<"$runs")
line="DEPLOY pass: $(jq -r 'map(.workflowName) | join(", ")' <<<"$runs") — $url${via:+ (via $via)}"
record pass "$url" "$line"
echo "$line"
