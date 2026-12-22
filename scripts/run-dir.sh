#!/usr/bin/env bash
set -euo pipefail
. "$(dirname "$0")/factory-name.sh" || exit 2

usage() { echo "usage: run-dir.sh <in|out> {name}" >&2; exit 2; }
fail() { echo "FAIL: $*"; exit 1; }

[ "$#" -eq 2 ] || usage
mode=$1 name=$2
case "$mode" in in | out) ;; *) usage ;; esac
require_name "$name"

root=$(git rev-parse --show-toplevel)
git_dir=$(git rev-parse --path-format=absolute --git-dir)
common=$(git rev-parse --path-format=absolute --git-common-dir)
[ "$git_dir" != "$common" ] || fail "run-dir.sh $mode runs from a feature worktree"
main=$(dirname "$common")

carry() {
  local src=$1 dst=$2 rel
  if [ -d "$src" ]; then
    while IFS= read -r -d '' rel; do
      carry "$src/${rel#./}" "$dst/${rel#./}"
    done < <(cd "$src" && find . ! -type d -print0)
    return 0
  fi
  [ -e "$dst" ] && return 0
  mkdir -p "$(dirname "$dst")" || fail "mkdir for $dst"
  cp -p "$src" "$dst" || fail "copy $src"
}

case "$mode" in
  in)
    items=()
    if [ -f "$main/docs/$name.md" ]; then
      carry "$main/docs/$name.md" "$root/docs/$name.md"
      items+=("docs/$name.md")
    fi
    if [ -d "$main/docs/$name" ]; then
      carry "$main/docs/$name" "$root/docs/$name"
      n=$(find "$main/docs/$name" -maxdepth 1 -type f -name '*.md' | wc -l)
      items+=("docs/$name/ ($((n)) parts)")
    fi
    for item in input.md items.md triage audit.md; do
      [ -e "$main/.factory/$name/$item" ] || continue
      carry "$main/.factory/$name/$item" "$root/.factory/$name/$item"
      if [ -d "$main/.factory/$name/$item" ]; then items+=("$item/"); else items+=("$item"); fi
    done
    if [ "${#items[@]}" -eq 0 ]; then
      echo "OK: nothing to carry"
    else
      list=$(printf '%s, ' "${items[@]}")
      echo "OK: carried ${list%, }"
    fi
    ;;
  out)
    factory="$root/.factory/$name" spec="$root/docs/$name.md" parts="$root/docs/$name"
    [ -d "$factory" ] || [ -f "$spec" ] || [ -d "$parts" ] || fail "nothing to record"
    record="$main/.factory/$name/record/$(date -u +%Y%m%dT%H%M%SZ)"
    mkdir -p "$(dirname "$record")" || fail "mkdir $(dirname "$record")"
    mkdir "$record" || fail "mkdir $record"
    abort() { rm -rf "$record"; fail "$@"; }
    if [ -d "$factory" ]; then
      cp -a "$factory" "$record/factory" || abort "copy .factory/$name"
    fi
    if [ -f "$spec" ] || [ -d "$parts" ]; then
      mkdir "$record/docs" || abort "mkdir $record/docs"
      if [ -f "$spec" ]; then cp -p "$spec" "$record/docs/" || abort "copy docs/$name.md"; fi
      if [ -d "$parts" ]; then cp -a "$parts" "$record/docs/" || abort "copy docs/$name/"; fi
    fi
    n=$(find "$record" -type f | wc -l)
    echo "OK: record $record — $((n)) files"
    ;;
esac
