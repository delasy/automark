#!/usr/bin/env bash

set -euo pipefail

HEADER='# Added from .env.example by scripts/sync-env.sh'

log() { printf '[env] %s\n' "$*" >&2; }

[ "$#" -le 2 ] || { echo "usage: scripts/sync-env.sh [checkout-path [port-offset]]" >&2; exit 2; }

# shellcheck source=port-offset.sh
. "$(dirname -- "${BASH_SOURCE[0]}")/port-offset.sh"

if [ "$#" -eq 2 ]; then
  ROOT=$1
  OFFSET=$2
else
  ROOT=$(git -C "${1:-$PWD}" rev-parse --show-toplevel 2>/dev/null) \
    || { log "FATAL: ${1:-$PWD} is not inside a git checkout"; exit 1; }

  OFFSET=$(port_offset "$ROOT") || { log "FATAL: could not compute the port offset for $ROOT"; exit 1; }
fi

TMP=
trap '[ -z "$TMP" ] || rm -f "$TMP"' EXIT

missing_lines() {
  awk '
    FILENAME == ARGV[1] {
      line = $0
      sub(/^[ \t]*(#[ \t]*)?(export[ \t]+)?/, "", line)
      if (match(line, /^[A-Za-z_][A-Za-z0-9_]*[ \t]*=/)) {
        key = substr(line, 1, RLENGTH)
        sub(/[ \t]*=$/, "", key)
        present[key] = 1
      }
      next
    }
    /^[A-Za-z_][A-Za-z0-9_]*=/ {
      key = substr($0, 1, index($0, "=") - 1)
      if (!(key in present)) {
        present[key] = 1
        print
      }
    }
  ' "$1" "$2"
}

key_list() {
  printf '%s\n' "$1" | sed 's/=.*//' | tr '\n' ',' | sed 's/,$//; s/,/, /g'
}

sync_env_file() {
  local example=$1 env=${1%.example} rel lines

  rel=${env#"$ROOT"/}

  if [ ! -e "$env" ] && [ ! -L "$env" ]; then
    log "$rel is missing; create it from $rel.example"
    return 0
  fi

  lines=$(missing_lines "$env" "$example")
  [ -n "$lines" ] || return 0

  if [ -L "$env" ] || [ ! -f "$env" ]; then
    log "$rel lacks $(key_list "$lines") from $rel.example; not a regular file, so add them by hand"
    return 0
  fi

  TMP=$(mktemp "$env.sync-env.XXXXXX")
  cp -p "$env" "$TMP"
  lines=$(missing_lines "$TMP" "$example" | localize_ports "$OFFSET")
  if [ -z "$lines" ]; then
    rm -f "$TMP"
    TMP=
    return 0
  fi

  if [ -s "$TMP" ] && [ -n "$(tail -c 1 "$TMP")" ]; then
    printf '\n' >> "$TMP"
  fi
  printf '%s\n%s\n' "$HEADER" "$lines" >> "$TMP"
  mv -f "$TMP" "$env"
  TMP=

  log "$rel: added $(key_list "$lines") (check their values)"
}

for example in "$ROOT"/apps/*/.env.example "$ROOT"/packages/*/.env.example; do
  [ -f "$example" ] || continue
  sync_env_file "$example"
done
