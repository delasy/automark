#!/usr/bin/env bash

set -euo pipefail

input=$(cat)
cwd=$(printf '%s' "$input" | jq -r '.cwd // empty')

[ -n "$cwd" ] || cwd=${CLAUDE_PROJECT_DIR:-$PWD}

common=$(git -C "$cwd" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) \
  || exit 0
main=$(CDPATH='' cd -P -- "$(dirname "$common")" && pwd -P) || exit 0
here=$(CDPATH='' cd -P -- "$cwd" && pwd -P) || exit 0

[ "$(dirname "$here")" = "$main/.claude/worktrees" ] || exit 0
record="$main/.worktrees/.managed/cw-$(basename "$here").json"

if [ ! -L "$record" ] && [ -f "$record" ] \
  && jq -e --arg path "$here" '.status == "ready" and .path == $path' "$record" >/dev/null 2>&1; then
  exit 0
fi

log="$main/.worktrees/.managed/adopt-$(basename "$here").log"
mkdir -p "$(dirname "$log")"

nohup "$main/scripts/worktree.sh" adopt "$here" >>"$log" 2>&1 &

cat <<MSG
This worktree has no worktree.sh ownership record marked ready, so its .env
files, isolated database, and port assignment are missing or incomplete.
Provisioning was just started in the background; its log is $log

Do not start the dev server, run migrations, or run tests until it finishes.
It is done when the log's last line is the worktree path; failures end in a line
beginning "[worktree] FATAL:".
MSG
