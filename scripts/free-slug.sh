#!/usr/bin/env bash
set -euo pipefail

spec_ok=0 claim=0
while [ "$#" -gt 0 ]; do
  case "$1" in
    --spec-ok) spec_ok=1 ;;
    --claim) claim=1 ;;
    *) break ;;
  esac
  shift
done
[ "$#" -ge 1 ] || { echo "usage: free-slug.sh [--spec-ok] [--claim] <words>..." >&2; exit 2; }

max=40
[ "$claim" = 0 ] || max=60
base=$(printf '%s' "$*" | LC_ALL=C tr '[:upper:]' '[:lower:]' | sed -E 's/[^a-z0-9]+/-/g; s/^-+//; s/-+$//' | cut -c1-"$max" | sed -E 's/-+$//')
[ -n "$base" ] || { echo "FAIL: empty slug" >&2; exit 1; }
case "$base" in [a-z]*) ;; *) base="f-$base" ;; esac

main=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")
remote_heads=$(git -C "$main" ls-remote --heads origin 'worktree-*' 2>/dev/null | awk '{sub("refs/heads/", "", $2); print $2}' || true)
pr_heads=$(gh pr list --state all --limit 300 --json headRefName --jq '.[].headRefName' 2>/dev/null || true)

taken() {
  local s=$1
  [ -e "$main/.worktrees/$s" ] && return 0
  [ -e "$main/.claude/worktrees/$s" ] && return 0
  git -C "$main" show-ref --verify --quiet "refs/heads/worktree-$s" && return 0
  git -C "$main" show-ref --verify --quiet "refs/heads/claude/$s" && return 0
  grep -qxF "worktree-$s" <<<"$remote_heads" && return 0
  grep -qxF "worktree-$s" <<<"$pr_heads" && return 0
  if { [ -e "$main/docs/$s.md" ] || [ -e "$main/docs/$s" ] || [ -e "$main/.factory/$s" ]; } && { [ "$spec_ok" = 0 ] || [ "$s" != "$base" ]; }; then return 0; fi
  return 1
}

[ "$claim" = 0 ] || mkdir -p "$main/.factory"
for candidate in "$base" "$base"-{2..9}; do
  taken "$candidate" && continue
  if [ "$claim" = 1 ] && ! mkdir "$main/.factory/$candidate" 2>/dev/null; then
    [ -e "$main/.factory/$candidate" ] && continue
    echo "FAIL: cannot create $main/.factory/$candidate" >&2
    exit 1
  fi
  echo "$candidate"
  exit 0
done
echo "FAIL: $base and $base-2..9 are all taken" >&2
exit 1
