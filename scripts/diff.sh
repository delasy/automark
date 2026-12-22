#!/usr/bin/env bash
set -euo pipefail
. "$(dirname "$0")/factory-name.sh" || exit 2

usage() { echo "usage: diff.sh {name} <label> [--main] [-- <path>...]" >&2; exit 2; }
fail() { echo "FAIL: $*"; exit 1; }

[ "$#" -ge 2 ] || usage
name=$1 label=$2
shift 2
require_name "$name"
[[ "$label" =~ ^[a-z0-9][a-z0-9-]{0,40}$ ]] || { echo "diff.sh: bad label '$label'" >&2; usage; }
main=0
if [ "${1:-}" = --main ]; then main=1; shift; fi
if [ "$#" -gt 0 ]; then
  [ "$1" = -- ] && [ "$#" -ge 2 ] || usage
  shift
fi

root=$(git rev-parse --show-toplevel)
cd "$root"

if [ "$main" = 1 ]; then
  base=$(git merge-base origin/main HEAD 2>&1) || fail "base: ${base:-no merge base of origin/main and HEAD}"
else
  base=HEAD
fi
sha=$(git rev-parse --verify --quiet "$base^{commit}") || fail "base: '$base' is not a commit"

out="$root/.factory/$name/diffs"
mkdir -p "$out"
diff_tmp=$(mktemp "$out/.$label.diff.XXXXXX")
files_tmp=$(mktemp "$out/.$label.files.XXXXXX")
untracked=$(mktemp "$out/.$label.untracked.XXXXXX")
trap 'rm -f "$diff_tmp" "$files_tmp" "$untracked"' EXIT

prefix=(--src-prefix=a/ --dst-prefix=b/)
git diff --no-color --no-ext-diff "${prefix[@]}" "$sha" -- "$@" >"$diff_tmp" || fail "git diff against $sha"
git diff --no-color --name-status "$sha" -- "$@" >"$files_tmp" || fail "git diff --name-status against $sha"
git ls-files --others --exclude-standard -z -- "$@" >"$untracked" || fail "git ls-files --others"

while IFS= read -r -d '' file; do
  status=0
  git diff --no-color --no-ext-diff "${prefix[@]}" --no-index -- /dev/null "$file" >>"$diff_tmp" || status=$?
  [ "$status" -le 1 ] || fail "git diff --no-index $file exited $status"
  printf 'A\t%s\n' "$file" >>"$files_tmp"
done <"$untracked"

files=$(wc -l <"$files_tmp")
lines=$(wc -l <"$diff_tmp")
mv -f "$diff_tmp" "$out/$label.diff"
mv -f "$files_tmp" "$out/$label.files"
echo "OK: $out/$label.diff — $((files)) files, $((lines)) lines, base ${sha:0:12}"
