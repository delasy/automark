#!/usr/bin/env bash

# How long the release lock lasts before it counts as stalled, like a run stopped by a usage limit: release-lock.sh
# clears this machine's release folder lock held longer.
# shellcheck disable=SC2034 # read by the scripts that source this file
LOCK_STALE_SECONDS=14400

require_name() {
  local max=${2:-64}
  [[ "$1" =~ ^[a-z0-9][a-z0-9-]{0,$((max - 1))}$ ]] || { echo "${0##*/}: bad name '$1'" >&2; exit 2; }
}

wait_start() {
  local file=$1 limit=$2 now start
  now=$(date +%s)
  start=$(head -1 "$file" 2>/dev/null)
  if [[ "$start" =~ ^[0-9]+$ ]] && [ $((now - start)) -le $((limit + 1800)) ]; then echo "$start"; return; fi
  echo "$now" >"$file" && echo "$now"
}
