#!/usr/bin/env bash

set -euo pipefail

input=$(cat)
cwd=$(printf '%s' "$input" | jq -r '.cwd // empty')
[ -n "$cwd" ] || cwd=${CLAUDE_PROJECT_DIR:-$PWD}

common=$(git -C "$cwd" rev-parse --path-format=absolute --git-common-dir)
main=$(CDPATH='' cd -P -- "$(dirname "$common")" && pwd -P)
cd "$main"
exec "$main/scripts/worktree.sh" gc
