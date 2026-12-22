#!/usr/bin/env bash

set -euo pipefail

input=$(cat)
name=$(printf '%s' "$input" | jq -r '.name // empty')
cwd=$(printf '%s' "$input" | jq -r '.cwd // empty')

[ -n "$cwd" ] || cwd=${CLAUDE_PROJECT_DIR:-$PWD}
[ -n "$name" ] || { printf '[worktree] missing hook name\n' >&2; exit 1; }

common=$(git -C "$cwd" rev-parse --path-format=absolute --git-common-dir)
main=$(CDPATH='' cd -P -- "$(dirname "$common")" && pwd -P)
cd "$cwd"
path=$("$main/scripts/worktree.sh" create "$name")

case "$path" in
  /*) ;;
  *) printf '[worktree] create returned an invalid path\n' >&2; exit 1 ;;
esac

[[ "$path" != *$'\n'* ]] \
  || { printf '[worktree] create returned multiple stdout lines\n' >&2; exit 1; }

printf '%s\n' "$path"
