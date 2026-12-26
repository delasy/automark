#!/usr/bin/env bash

# Dev ports: web DEV_PORT_BASE, api +1000, state Worker +2000, api inspector +3000,
# state Worker inspector +4000, each plus the checkout's offset (0 for the main checkout).
DEV_PORT_BASE=26440
# shellcheck disable=SC2034 # scripts/worktree.sh, which sources this file, reads it
DEV_PORT_STEPS=(0 1000 2000 3000 4000)
PORT_OFFSET_MIN=100
PORT_OFFSET_SPAN=900
# A linked worktree outside the main checkout takes an offset from 1 to 99, below the managed
# range, and keeps it in its own gitignored .env.ports.
EXTERNAL_PORT_OFFSET_MIN=1
EXTERNAL_PORT_OFFSET_SPAN=99
EXTERNAL_PORT_FILE=.env.ports

sha256_hex() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum | cut -d' ' -f1
  else
    shasum -a 256 | cut -d' ' -f1
  fi
}

resolve_physical_path() {
  (CDPATH='' cd -P -- "$1" 2>/dev/null && pwd -P)
}

is_external_checkout() {
  case "$1/" in
    "$2"/*) return 1 ;;
  esac
}

external_port_offset() {
  local file="$1/$EXTERNAL_PORT_FILE" offset

  [ ! -L "$file" ] && [ -f "$file" ] || return 1
  offset=$(sed -n 's/^PORT_OFFSET=//p' "$file")
  [[ "$offset" =~ ^[1-9][0-9]?$ ]] || return 1
  [ "$offset" -ge "$EXTERNAL_PORT_OFFSET_MIN" ] || return 1
  [ "$offset" -lt $((EXTERNAL_PORT_OFFSET_MIN + EXTERNAL_PORT_OFFSET_SPAN)) ] || return 1
  printf '%s\n' "$offset"
}

checkout_key_from() {
  local root=$1 main_root=$2 base

  if [ "$root" = "$main_root" ]; then
    printf 'main\n'
    return
  fi

  base=$(basename "$root")

  if is_external_checkout "$root" "$main_root"; then
    printf 'ext-%s-%s\n' "$(printf '%s' "$base" | LC_ALL=C tr -c 'A-Za-z0-9' '-' | cut -c1-40)" \
      "$(printf '%s' "$root" | sha256_hex | cut -c1-8)"
    return
  fi

  case "$(dirname "$root")" in
    "$main_root/.worktrees") printf '%s\n' "$base" ;;
    "$main_root/.claude/worktrees") printf 'cw-%s\n' "$base" ;;
    *) return 1 ;;
  esac
}

port_offset() {
  local root git_common main_root parent key record offset

  root=$(resolve_physical_path "$1") || return 1
  [ -n "$root" ] || return 1

  git_common=$(git -C "$root" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) \
    || return 1

  main_root=$(resolve_physical_path "$(dirname "$git_common")") || return 1

  if [ "$root" = "$main_root" ]; then
    printf '0\n'
    return
  fi

  if is_external_checkout "$root" "$main_root"; then
    external_port_offset "$root"
    return
  fi

  key=$(checkout_key_from "$root" "$main_root") || return 1
  [ "$key" != "main" ] || return 1

  parent=$(dirname "$root")
  [ ! -L "$parent" ] && [ -d "$parent" ] || return 1
  [ "$(resolve_physical_path "$parent")" = "$parent" ] || return 1

  [[ "$key" =~ ^[A-Za-z0-9][A-Za-z0-9-]{0,63}$ ]] || return 1

  record="$main_root/.worktrees/.managed/$key.json"
  [ ! -L "$record" ] && [ -f "$record" ] || return 1
  command -v jq >/dev/null 2>&1 || return 1

  offset=$(jq -er --arg name "$key" --arg path "$root" \
    --argjson min "$PORT_OFFSET_MIN" --argjson span "$PORT_OFFSET_SPAN" \
    --argjson base "$DEV_PORT_BASE" '
    select([
      .version == 3,
      (.status == "creating" or .status == "ready"),
      .name == $name,
      .path == $path,
      (.port_offset | type == "number"),
      (.web_port | type == "number"),
      (.api_port | type == "number"),
      .port_offset >= $min,
      .port_offset < ($min + $span),
      .web_port == ($base + .port_offset),
      .api_port == ($base + 1000 + .port_offset)
    ] | all) | .port_offset
  ' "$record") || return 1

  [[ "$offset" =~ ^[0-9]+$ ]] || return 1
  printf '%s\n' "$offset"
}

localize_ports() {
  local web_base=$DEV_PORT_BASE api_base=$((DEV_PORT_BASE + 1000))
  local web=$((web_base + $1)) api=$((api_base + $1))

  sed -E \
    -e 's#http://localhost:'"$web_base"'([^0-9]|$)#http://localhost:'"$web"'\1#g' \
    -e 's#http://localhost:'"$api_base"'([^0-9]|$)#http://localhost:'"$api"'\1#g'
}

if [ "${BASH_SOURCE[0]:-}" = "$0" ]; then
  set -euo pipefail

  if [ "$#" -ne 1 ]; then
    echo "usage: scripts/port-offset.sh <checkout-path>" >&2
    exit 2
  fi

  port_offset "$1"
fi
