#!/usr/bin/env bash
set -uo pipefail
. "$(dirname "$0")/factory-name.sh" || exit 2

mode='merge'
case "${1:-}" in
  --fresh) mode='fresh'; shift ;;
  --continue) mode='continue'; shift ;;
  --abort) mode='abort'; shift ;;
esac
[ "$#" -eq 1 ] || { echo "usage: sync-main.sh [--continue|--abort|--fresh] {name}" >&2; exit 2; }
name=$1
require_name "$name"
root=$(git rev-parse --show-toplevel)
cd "$root" || exit 1
log="$root/.factory/$name/logs/sync-$(date -u +%Y%m%dT%H%M%SZ).log"
mkdir -p "$(dirname "$log")"

merging() { git rev-parse -q --verify MERGE_HEAD >/dev/null; }
unmerged() { git diff --name-only --diff-filter=U | paste -sd, - | sed 's/,/, /g'; }
push() { git push -u origin HEAD >>"$log" 2>&1 || { echo "FAIL: push — log: $log"; exit 1; }; }

refresh() {
  local failed
  failed=$(./scripts/setup-checkout.sh catch-up "$1" "$2" 2>>"$log") \
    || { echo "${failed:-FAIL: refresh} — log: $log"; exit 1; }
}

case "$mode" in
  abort)
    merging || { echo "OK: aborted — no merge in progress"; exit 0; }
    git merge --abort >>"$log" 2>&1 || { echo "FAIL: abort — log: $log"; exit 1; }
    echo "OK: aborted"
    exit 0
    ;;
  continue)
    merging || { echo "FAIL: no merge in progress"; exit 1; }
    target=$(git rev-parse MERGE_HEAD)
    old_base=$(git merge-base HEAD MERGE_HEAD)
    touched=$( { git diff --name-only; git ls-files --others --exclude-standard; } | sort -u)
    if grep -qE "^(\\.factory/|docs/[^/]+\$|docs/$name/)" <<<"$touched"; then
      echo "FAIL: .factory/ or a docs/ spec would be committed (are both gitignored on this branch?)"
      exit 1
    fi
    marked=$(while IFS= read -r f; do
      if [ -f "$f" ] && grep -IqE '^(<{7}|>{7}|\|{7})( |$)' -- "$f"; then printf '%s\n' "$f"; fi
    done <<<"$touched" | paste -sd, - | sed 's/,/, /g')
    [ -z "$marked" ] || { echo "FAIL: conflict markers remain in $marked"; exit 1; }
    git add -A >>"$log" 2>&1 || { echo "FAIL: stage — log: $log"; exit 1; }
    left=$(unmerged)
    [ -z "$left" ] || { echo "FAIL: unmerged paths remain: $left"; exit 1; }
    git commit -q --no-edit >>"$log" 2>&1 || { echo "FAIL: hook — merge commit rejected (pre-commit gates) — log: $log"; exit 1; }
    push
    refresh "$old_base" "$target"
    echo "OK: merged $(git rev-parse --short HEAD)"
    exit 0
    ;;
esac

finish_up_to_date() {
  echo "OK: up to date with ${target:0:7}"
  exit 0
}

if [ "$mode" = merge ] && merging; then
  echo "sync-main: aborting a merge left in progress" >>"$log"
  git merge --abort >>"$log" 2>&1 || { echo "FAIL: a merge is in progress and won't abort — log: $log"; exit 1; }
fi
{ git diff --quiet && git diff --cached --quiet; } || { echo "FAIL: dirty — commit first (commit-push.sh)"; exit 1; }
git fetch origin main >>"$log" 2>&1 || { echo "FAIL: fetch — log: $log"; exit 1; }
target=$(git rev-parse origin/main)
before=$(git rev-parse HEAD)

if [ "$mode" = fresh ]; then
  [ "$before" = "$target" ] && finish_up_to_date
  if [ -n "$(git rev-list -1 "$target..HEAD")" ]; then
    branch=$(git branch --show-current)
    merged=""
    if [ -n "$branch" ]; then
      merged=$(gh pr list --head "$branch" --state merged --json number,headRefOid \
        --jq '.[] | "\(.number) \(.headRefOid)"' 2>>"$log") \
        || { echo "FAIL: gh pr list — log: $log"; exit 1; }
    fi
    [ -n "$merged" ] \
      || { echo "FAIL: HEAD has commits not on origin/main and no merged PR exists for this branch — run sync-main.sh $name to merge main instead"; exit 1; }
    covered="" prs="" heads=()
    while read -r number head; do
      prs+="${prs:+, }#$number"
      heads+=("$head")
      if ! git cat-file -e "$head^{commit}" 2>/dev/null; then
        git fetch origin "refs/pull/$number/head" >>"$log" 2>&1 \
          || { echo "FAIL: fetch PR #$number head — log: $log"; exit 1; }
      fi
      git merge-base --is-ancestor "$before" "$head" 2>>"$log"
      case $? in
        0) covered=$number; break ;;
        1) ;;
        *) echo "FAIL: compare HEAD with PR #$number head ${head:0:7} — log: $log"; exit 1 ;;
      esac
    done <<<"$merged"
    if [ -z "$covered" ]; then
      shown=10
      count=$(git rev-list --count "$before" --not "$target" "${heads[@]}")
      lost=$(git log -n "$shown" --format='%h %s' "$before" --not "$target" "${heads[@]}" \
        | awk '{ printf "%s%s", (NR > 1 ? "; " : ""), $0 }')
      [ "$count" -le "$shown" ] || lost+="; +$((count - shown)) more"
      echo "FAIL: HEAD has $count commit(s) in no merged PR ($prs), which a reset would lose: $lost"
      exit 1
    fi
    echo "sync-main: HEAD ${before:0:7} is in merged PR #$covered" >>"$log"
  fi
  git reset --keep "$target" >>"$log" 2>&1 || { echo "FAIL: move — log: $log"; exit 1; }
  refresh "$before" "$target"
  echo "OK: moved to ${target:0:7}"
  exit 0
fi

branch=$(git branch --show-current)
if [ -n "$branch" ] && git fetch origin "$branch" >>"$log" 2>&1 \
  && [ "$before" != "$(git rev-parse "origin/$branch")" ] && git merge-base --is-ancestor HEAD "origin/$branch"; then
  git merge --ff-only "origin/$branch" >>"$log" 2>&1 || { echo "FAIL: fast-forward to origin/$branch — log: $log"; exit 1; }
  refresh "$before" HEAD
fi
git merge-base --is-ancestor "$target" HEAD && finish_up_to_date
old_base=$(git merge-base "$target" HEAD)
if ! git merge --no-edit origin/main >>"$log" 2>&1; then
  files=$(unmerged)
  if merging && [ -n "$files" ]; then
    echo "CONFLICT: $files"
    exit 1
  fi
  if merging; then git merge --abort >>"$log" 2>&1; fi
  echo "FAIL: merge — log: $log"
  exit 1
fi
push
refresh "$old_base" "$target"
echo "OK: merged $(git rev-parse --short HEAD)"
