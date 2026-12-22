#!/usr/bin/env bash

set -euo pipefail

input=$(cat)
name=$(printf '%s' "$input" | jq -r '.name // empty')
path=$(printf '%s' "$input" | jq -r '.worktree_path // empty')
cwd=$(printf '%s' "$input" | jq -r '.cwd // empty')

[ -n "$cwd" ] || cwd=${CLAUDE_PROJECT_DIR:-$PWD}
[ -n "$name" ] || { [ -n "$path" ] && name=$(basename "$path"); }
[ -n "$name" ] || { printf '[worktree] missing hook name\n' >&2; exit 1; }

common=$(git -C "$cwd" rev-parse --path-format=absolute --git-common-dir)
main=$(CDPATH='' cd -P -- "$(dirname "$common")" && pwd -P)
cd "$main"
exec "$main/scripts/worktree.sh" remove "$name"
