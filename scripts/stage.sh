#!/usr/bin/env bash
# Prints the project's stage line (.claude/guidance/stage.md): the later of CLAUDE.md's `Stage:` line and the stage a
# live production user count gives when CLOUDFLARE_API_TOKEN is exported.
set -uo pipefail

[ "$#" -eq 0 ] || { echo "usage: stage.sh" >&2; exit 2; }
root=$(git rev-parse --show-toplevel)
cd "$root" || exit 1

rank() {
  case "$1" in
    pre-launch) echo 0 ;;
    early) echo 1 ;;
    growing) echo 2 ;;
    established) echo 3 ;;
    *) echo -1 ;;
  esac
}

line=$(grep -m1 -E '^Stage: ' CLAUDE.md 2>/dev/null)
line=${line:-Stage: pre-launch (0 users)}
declared=$(awk '{print $2}' <<<"$line")
[ "$(rank "$declared")" -ge 0 ] || { echo "FAIL: CLAUDE.md Stage line names no known stage: $line" >&2; exit 1; }

if [ -n "${CLOUDFLARE_API_TOKEN:-}" ]; then
  forward=CLOUDFLARE_API_TOKEN
  [ -z "${CLOUDFLARE_ACCOUNT_ID:-}" ] || forward+=,CLOUDFLARE_ACCOUNT_ID
  out=$(DX_FORWARD=$forward ./dx.sh bun run --cwd packages/db wrangler d1 execute automark --remote --json \
    --command 'SELECT COUNT(*) AS n FROM "user"' 2>/dev/null)
  users=$(jq -r '.[0].results[0].n // empty' <<<"$out" 2>/dev/null)
  if [[ "$users" =~ ^[0-9]+$ ]]; then
    if [ "$users" -ge 100 ]; then live=established
    elif [ "$users" -ge 11 ]; then live=growing
    elif [ "$users" -ge 1 ]; then live=early
    else live=pre-launch
    fi
    if [ "$(rank "$live")" -ge "$(rank "$declared")" ]; then
      echo "Stage: $live ($users users, live count)"
    else
      echo "Stage: $declared ($users users, live count; CLAUDE.md sets the floor)"
    fi
    exit 0
  fi
fi
echo "$line"
