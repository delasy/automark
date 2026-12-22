#!/usr/bin/env bash
set -uo pipefail
. "$(dirname "$0")/factory-name.sh" || exit 2

usage() { echo "usage: commit-push.sh [--no-push] {name} <subject>" >&2; exit 2; }

push=1
if [ "${1:-}" = --no-push ]; then push=0; shift; fi
[ "$#" -eq 2 ] || usage
name=$1 subject=$2
require_name "$name"
root=$(git rev-parse --show-toplevel)
cd "$root" || exit 1
log_dir="$root/.factory/$name/logs"
mkdir -p "$log_dir"
log="$log_dir/commit-$(date -u +%Y%m%dT%H%M%SZ).log"

branch=$(git branch --show-current)
case "$branch" in
  "" | main | master) echo "FAIL: branch — refusing to commit on '${branch:-detached HEAD}'"; exit 1 ;;
esac

git add -A >>"$log" 2>&1
staged=$(git diff --cached --name-only)
if grep -qE "^(\\.factory/|docs/[^/]+\$|docs/$name/)" <<<"$staged"; then
  git reset -q >>"$log" 2>&1
  echo "FAIL: branch — .factory/ or a docs/ spec would be committed (are both gitignored on this branch?) — log: $log"
  exit 1
fi

if ! git diff --cached --quiet; then
  git commit -q -m "$subject" >>"$log" 2>&1 || { echo "FAIL: hook — commit rejected (pre-commit gates) — log: $log"; exit 1; }
fi

result=pushed
if [ "$push" = 0 ]; then
  result=committed
else
  git push -u origin HEAD >>"$log" 2>&1 || { echo "FAIL: push — log: $log"; exit 1; }
fi
echo "OK: $(git rev-parse --short HEAD) $result"
