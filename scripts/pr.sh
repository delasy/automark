#!/usr/bin/env bash
set -uo pipefail
. "$(dirname "$0")/factory-name.sh" || exit 2

usage() { echo "usage: pr.sh <create {name} <title> | refresh {name} | shots {name} | ready {name} | merge {name}> [--pr <N>]" >&2; exit 2; }

cmd=${1:-}
name=${2:-}
[ -n "$cmd" ] && [ -n "$name" ] || usage
require_name "$name"
shift 2
here=$(cd "$(dirname "$0")" && pwd)
root=$(git rev-parse --show-toplevel)
body="$root/.factory/$name/pr-body.md"
ledger="$root/.factory/$name/run.json"
st() { "$here/state.sh" "$name" "$@"; }
last() { tail -1 <<<"$1"; }

E2E_POLL=15
E2E_ATTEMPTS=60
CHANGELOG_DIR=packages/shared/src/changelog/

set_number() {
  case "$#" in
    0) number=$([ -f "$ledger" ] && st get '.pr.number // empty') ;;
    2) [ "$1" = --pr ] && [[ "$2" =~ ^[1-9][0-9]*$ ]] || usage; number=$2 ;;
    *) usage ;;
  esac
  [ -n "$number" ] || { echo "FAIL: no PR in run.json — pass --pr <N>"; exit 1; }
}

need_body() { [ -s "$body" ] || { echo "FAIL: no PR body at $body"; exit 1; }; }

# label_e2e_if_needed: labels #$number e2e when ci-scope.sh says origin/main..HEAD needs it; false when it does not.
label_e2e_if_needed() {
  local scope out tip=${1:-HEAD}
  scope=$("$here/ci-scope.sh" --base origin/main --head "$tip" 2>&1) || { echo "FAIL: ci-scope.sh — $(last "$scope")"; exit 1; }
  grep -qx 'e2e=true' <<<"$scope" || return 1
  gh pr view "$number" --json labels --jq '.labels[].name' 2>/dev/null | grep -qx e2e && return 1
  out=$(gh label create e2e --force --color 0E8A16 --description "Runs the E2E workflow" 2>&1) \
    || { echo "FAIL: gh label create e2e — $(last "$out")"; exit 1; }
  out=$(gh pr edit "$number" --add-label e2e 2>&1) || { echo "FAIL: gh pr edit #$number --add-label e2e — $(last "$out")"; exit 1; }
}

wait_e2e_started() {
  local runs id jobs attempt
  for ((attempt = 0; attempt < E2E_ATTEMPTS; attempt++)); do
    [ "$attempt" -eq 0 ] || sleep "$E2E_POLL"
    runs=$(gh run list --workflow e2e.yml --commit "$head" --event pull_request --limit 50 \
      --json databaseId,status,conclusion 2>/dev/null) || continue
    jq -e 'any(.[]; .status == "completed" and .conclusion != "skipped" and .conclusion != "cancelled")' <<<"$runs" >/dev/null && return 0
    while IFS= read -r id; do
      [ -n "$id" ] || continue
      jobs=$(gh run view "$id" --json jobs --jq '[.jobs[] | select(.conclusion != "skipped")] | length' 2>/dev/null) || continue
      [ "${jobs:-0}" -gt 0 ] && return 0
    done < <(jq -r '.[] | select(.status != "completed") | .databaseId' <<<"$runs")
  done
  echo "FAIL: no e2e run started on ${head:0:7} after $((E2E_ATTEMPTS * E2E_POLL / 60)) min"
  exit 1
}

# check_version: a PR that adds a changelog entry must carry a root package.json version above origin/main's.
check_version() {
  local mine theirs
  git diff --quiet --diff-filter=A "origin/main...$head" -- "$CHANGELOG_DIR" && return 0
  mine=$(git show "$head:package.json" | jq -r .version)
  theirs=$(git show origin/main:package.json | jq -r .version)
  if [ "$mine" = "$theirs" ] || [ "$(printf '%s\n%s\n' "$mine" "$theirs" | sort -V | tail -1)" != "$mine" ]; then
    echo "FAIL: version $mine taken — origin/main is at $theirs; sync, re-run release-feature, wait for CI"
    exit 1
  fi
}

merge_commit() {
  local sha=""
  for _ in 1 2 3 4 5 6; do
    sha=$(gh pr view "$number" --json mergeCommit --jq '.mergeCommit.oid // empty')
    [ -n "$sha" ] && break
    sleep 5
  done
  echo "$sha"
}

publish_shots() {
  local dir="$root/.factory/$name/shots" repo index ref remote tip tree sha file blob
  local -a files=()
  for file in "$dir"/*.png; do [ -f "$file" ] && files+=("$file"); done
  [ "${#files[@]}" -gt 0 ] || { echo "OK: no shots"; exit 0; }
  repo=$(gh repo view --json url --jq .url 2>/dev/null)
  [ -n "$repo" ] || { echo "FAIL: gh repo view"; exit 1; }
  index=$(mktemp -u "$dir/.index.XXXXXX")
  trap 'rm -f "$index" "$index.lock"' EXIT
  for file in "${files[@]}"; do
    blob=$(git hash-object -w --no-filters -- "$file") || { echo "FAIL: git hash-object $file"; exit 1; }
    GIT_INDEX_FILE=$index git update-index --add --cacheinfo "100644,$blob,${file##*/}" || { echo "FAIL: git update-index $file"; exit 1; }
  done
  tree=$(GIT_INDEX_FILE=$index git write-tree) || { echo "FAIL: git write-tree"; exit 1; }
  ref="refs/heads/factory-assets/$name"
  remote=$(git ls-remote origin "$ref" 2>&1) || { echo "FAIL: git ls-remote — $(last "$remote")"; exit 1; }
  tip=${remote%%[[:space:]]*}
  if [ -n "$tip" ] && ! git cat-file -e "$tip^{commit}" 2>/dev/null; then
    git fetch --quiet --no-tags --no-write-fetch-head --refmap= origin "$ref" 2>/dev/null || { echo "FAIL: git fetch $ref"; exit 1; }
  fi
  if [ -n "$tip" ] && [ "$(git rev-parse "$tip^{tree}" 2>/dev/null)" = "$tree" ]; then
    sha=$tip
  else
    sha=$(GIT_AUTHOR_NAME=factory GIT_AUTHOR_EMAIL=factory@automark.example GIT_COMMITTER_NAME=factory GIT_COMMITTER_EMAIL=factory@automark.example \
      git commit-tree "$tree" ${tip:+-p "$tip"} -m "factory shots: $name") || { echo "FAIL: git commit-tree"; exit 1; }
    remote=$(git push --quiet --no-verify origin "$sha:$ref" 2>&1) || { echo "FAIL: git push $ref — $(last "$remote")"; exit 1; }
  fi
  for file in "${files[@]}"; do
    printf '![%s](%s/blob/%s/%s?raw=true)\n' "${file##*/}" "$repo" "$sha" "${file##*/}"
  done
}

case "$cmd" in
  create)
    title=${1:-}
    [ "$#" -eq 1 ] && [ -n "$title" ] || usage
    [ -f "$ledger" ] || { echo "FAIL: no run.json — run state.sh $name init <kind> first"; exit 1; }
    need_body
    branch=$(git branch --show-current)
    existing=$(gh pr list --head "$branch" --state open --json number,url --jq 'first // empty | "\(.number) \(.url)"')
    if [ -n "$existing" ]; then
      number=${existing%% *} url=${existing#* }
      gh pr edit "$number" --title "$title" --body-file "$body" >/dev/null || { echo "FAIL: gh pr edit #$number"; exit 1; }
    else
      url=$(gh pr create --draft --base main --head "$branch" --title "$title" --body-file "$body" 2>&1 | tail -1)
      number=${url##*/}
      [[ "$number" =~ ^[0-9]+$ ]] || { echo "FAIL: gh pr create — $url"; exit 1; }
    fi
    st set .pr "$(jq -n --argjson n "$number" --arg u "$url" --arg t "$title" '{number: $n, url: $u, title: $t}')" \
      || { echo "FAIL: #$number $url is open, but run.json did not record it"; exit 1; }
    echo "OK: #$number $url"
    ;;
  refresh)
    set_number "$@"
    need_body
    gh pr edit "$number" --body-file "$body" >/dev/null || { echo "FAIL: gh pr edit #$number"; exit 1; }
    echo "OK: #$number body refreshed, $(wc -c <"$body") bytes"
    ;;
  shots)
    [ "$#" -eq 0 ] || usage
    publish_shots
    ;;
  ready)
    set_number "$@"
    labeled=""
    git fetch --quiet origin main 2>/dev/null || { echo "FAIL: git fetch origin main"; exit 1; }
    if label_e2e_if_needed; then labeled=", labeled e2e"; fi
    out=$(gh pr ready "$number" 2>&1) || { echo "FAIL: gh pr ready #$number — $(last "$out")"; exit 1; }
    echo "OK: #$number ready$labeled"
    ;;
  merge)
    set_number "$@"
    info=$(gh pr view "$number" --json state,isDraft,headRefOid,headRefName,mergeable) || { echo "FAIL: gh pr view #$number"; exit 1; }
    state=$(jq -r .state <<<"$info") head=$(jq -r .headRefOid <<<"$info") branch=$(jq -r .headRefName <<<"$info")
    [ "$state" = OPEN ] || { echo "FAIL: PR #$number is $state"; exit 1; }
    [ "$(jq -r .isDraft <<<"$info")" != true ] || { echo "FAIL: #$number is a draft — pr.sh ready first"; exit 1; }
    [ "$head" = "$(git rev-parse HEAD)" ] || { echo "FAIL: local HEAD differs from the PR head ${head:0:7}; push first"; exit 1; }
    [ "$(jq -r .mergeable <<<"$info")" != CONFLICTING ] || { echo "FAIL: behind origin/main — PR #$number conflicts with main; run sync-main.sh"; exit 1; }
    git fetch --quiet origin main 2>/dev/null || { echo "FAIL: git fetch origin main"; exit 1; }
    git merge-base --is-ancestor origin/main "$head" || { echo "FAIL: behind origin/main — run sync-main.sh, then wait for CI"; exit 1; }
    check_version
    if label_e2e_if_needed "$head"; then wait_e2e_started; fi
    "$here/wait-ci.sh" "$name" "$number" >/dev/null || { echo "FAIL: checks are not all green on ${head:0:7} — wait-ci.sh $name"; exit 1; }
    git fetch --quiet origin main 2>/dev/null || { echo "FAIL: git fetch origin main"; exit 1; }
    git merge-base --is-ancestor origin/main "$head" || { echo "FAIL: behind origin/main — run sync-main.sh, then wait for CI"; exit 1; }
    out=$(gh pr merge "$number" --squash --match-head-commit "$head" 2>&1) || { echo "FAIL: merge refused — $(last "$out")"; exit 1; }
    sha=$(merge_commit)
    if [ -f "$ledger" ]; then
      st put .merge_sha "$sha"
      st put .status merged
    fi
    git push origin --delete "$branch" >/dev/null 2>&1 || true
    echo "OK: merged #$number as ${sha:0:7}"
    ;;
  *) usage ;;
esac
