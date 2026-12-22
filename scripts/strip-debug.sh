#!/usr/bin/env bash
set -euo pipefail

[ "$#" -eq 0 ] || { echo "usage: strip-debug.sh" >&2; exit 2; }
fail() { echo "FAIL: $*"; exit 1; }

root=$(git rev-parse --show-toplevel 2>/dev/null) || fail "not inside a git checkout"
cd "$root"
list=$(mktemp)
trap 'rm -f "$list"' EXIT

list_marked() {
  local status=0
  grep -rl --null "#debug-agent-start" --include="*.ts" --include="*.tsx" --include="*.js" \
    --include="*.jsx" apps packages >"$list" || status=$?
  [ "$status" -le 1 ] || fail "grep over apps packages exited $status"
}

list_marked
files=()
while IFS= read -r -d '' file; do files+=("$file"); done <"$list"
[ "${#files[@]}" -gt 0 ] || { echo "OK: removed 0 blocks from 0 files"; exit 0; }
blocks=$(perl -Mwarnings=FATAL,inplace -0pi -e '$n += s{^[ \t]*// #debug-agent-start\n.*?^[ \t]*// #debug-agent-end[ \t]*\n}{}gms;
  END { print STDOUT $n + 0 }' "${files[@]}") || fail "perl exited $? rewriting ${files[*]}"
list_marked
[ ! -s "$list" ] || fail "unstripped #debug-agent-start left in $(tr '\0' '\n' <"$list" | paste -sd ' ' -)"
echo "OK: removed $blocks blocks from ${#files[@]} files"
