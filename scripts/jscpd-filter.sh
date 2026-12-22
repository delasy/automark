#!/usr/bin/env bash
set -euo pipefail

[ "$#" -eq 1 ] || { echo "usage: jscpd-filter.sh <diff-path>" >&2; exit 2; }
fail() { echo "FAIL: $*"; exit 1; }

root=$(git rev-parse --show-toplevel)
diff=$1
output=$(jq -r '.output // "report"' "$root/.jscpd.json" 2>/dev/null) || fail "cannot read output from $root/.jscpd.json"
report="$root/${output#./}/jscpd-report.json"
[ -f "$diff" ] && [ -r "$diff" ] || fail "no diff at $diff"
[ -f "$report" ] && [ -r "$report" ] || fail "no jscpd report at $report"
jq -e '.duplicates | type == "array"' "$report" >/dev/null 2>&1 || fail "unparseable jscpd report: $report"
if [ -s "$diff" ] && ! grep -q '^diff ' "$diff"; then fail "not a unified diff: $diff"; fi

ranges=$(mktemp)
trap 'rm -f "$ranges"' EXIT

awk '
  function count(spec, parts) { return split(spec, parts, ",") > 1 ? parts[2] + 0 : 1 }
  old > 0 || new > 0 {
    c = substr($0, 1, 1)
    if (c == " ") { old--; new-- } else if (c == "-") { old-- } else if (c == "+") { new-- }
    next
  }
  /^\+\+\+ / {
    file = substr($0, 5); sub(/\t.*$/, "", file)
    if (file == "/dev/null") file = ""; else sub(/^b\//, "", file)
    next
  }
  /^@@ / {
    split($0, f, " ")
    old = count(substr(f[2], 2)); new = count(substr(f[3], 2))
    start = substr(f[3], 2) + 0
    if (file != "" && new > 0) printf "%s\t%d\t%d\n", file, start, start + new - 1
  }
' "$diff" >"$ranges" || fail "cannot parse diff: $diff"
total=$(grep -c . "$ranges" || true)
if [ "$total" -eq 0 ] && grep -qE '^@@ -[0-9]+(,[0-9]+)? \+[0-9]+(,[1-9][0-9]*)? @@' "$diff"; then
  fail "parsed 0 changed ranges from a diff with added lines: $diff"
fi

jq -r --rawfile ranges "$ranges" --arg root "$root/" --argjson total "$total" '
  def norm: ltrimstr("./") | ltrimstr($root);
  def at(v; loc): (if (v | type) == "object" then v.line else v end) // loc.line;
  def side: {name: (.name | norm), start: at(.start; .startLoc), end: at(.end; .endLoc)};
  [$ranges | split("\n")[] | select(length > 0) | split("\t") | {file: .[0], start: (.[1] | tonumber), end: (.[2] | tonumber)}] as $r
  | def hits($s): [$r | to_entries[] | select(.value.file == $s.name and .value.start <= $s.end and .value.end >= $s.start) | .key];
  [.duplicates[] | {lines: (.lines // 0), tokens: (.tokens // .tokenCount // 0), a: (.firstFile | side), b: (.secondFile | side)}] as $all
  | [$all[] | . + {hits: (hits(.a) + hits(.b))} | select(.hits | length > 0)] as $kept
  | "OK: \($kept | length) of \($all | length) pairs touch \([$kept[].hits[]] | unique | length) of \($total) changed ranges",
    ($kept | sort_by(-.lines)[] | "\(.lines)\t\(.tokens)\t\(.a.name):\(.a.start)-\(.a.end)\t\(.b.name):\(.b.start)-\(.b.end)")
' "$report" || fail "cannot filter $report"
