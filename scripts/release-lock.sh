#!/usr/bin/env bash
set -uo pipefail
. "$(dirname "$0")/factory-name.sh" || exit 2

cmd=${1:-}
name=${2:-}
[ -z "$name" ] || require_name "$name"
common=$(git rev-parse --path-format=absolute --git-common-dir)
lock="$common/factory-release.lock"
WAIT=21600
POLL=30
ORPHAN=60

holder() { cat "$lock/owner" 2>/dev/null | head -1; }

stale() {
  local since path
  since=$(sed -n 3p "$lock/owner" 2>/dev/null)
  path=$(sed -n 2p "$lock/owner" 2>/dev/null)
  [ -n "$path" ] && [ ! -d "$path" ] && return 0
  [ -n "$since" ] && [ $(($(date +%s) - since)) -gt "$LOCK_STALE_SECONDS" ] && return 0
  [ -z "$since" ] && [ -d "$lock" ] && [ $(($(date +%s) - $(stat -c %Y "$lock"))) -gt "$ORPHAN" ] && return 0
  return 1
}

case "$cmd" in
  acquire)
    max=${3:-} until=${4:-} until_reason=${5:-}
    [ -n "$name" ] && [[ -z "$max" || "$max" =~ ^[1-9][0-9]{0,3}$ ]] && [[ -z "$until" || ( -n "$max" && "$until" =~ ^[1-9][0-9]*$ ) ]] \
      && [[ -z "$until_reason" || -n "$until" ]] \
      || { echo "usage: release-lock.sh acquire {name} [max-minutes [until-epoch [until-reason]]]" >&2; exit 2; }
    limit=$WAIT
    [ -z "$max" ] || limit=$((max * 60))
    # until-epoch: the caller's own deadline (pr.sh lock --release-lock shares one across both locks); the wait
    # also ends there. Its FAIL names max-minutes, the whole call's limit, unless until-epoch ended the wait and the
    # caller gave until-reason, which then stands in for 'after <max-minutes> min' (pr.sh: 'by the --until deadline').
    [ -n "$until" ] || until=0
    wait_file="$common/factory-release-wait.$name"
    trap 'rm -f "$wait_file"' EXIT
    trap 'trap - EXIT; exit 143' TERM INT HUP
    start=$(wait_start "$wait_file" "$limit") || { echo "FAIL: could not write $wait_file"; exit 1; }
    while :; do
      if mkdir "$lock" 2>/dev/null; then
        printf '%s\n%s\n%s\n' "$name" "$(git rev-parse --show-toplevel)" "$(date +%s)" >"$lock/owner"
        echo "OK: lock held by $name"
        exit 0
      fi
      [ "$(holder)" = "$name" ] && { echo "OK: lock held by $name"; exit 0; }
      if stale; then
        echo "release-lock: clearing stale lock held by $(holder)" >&2
        rm -rf "$lock"
        continue
      fi
      now=$(date +%s)
      ended=''
      [ $((now - start)) -lt "$limit" ] || ended="after $((limit / 60)) min"
      # A passed until-epoch wins, so a caller's loop of short tries learns that its overall deadline is spent.
      [ "$until" -eq 0 ] || [ "$now" -lt "$until" ] || ended=${until_reason:-after $((limit / 60)) min}
      if [ -n "$ended" ]; then
        echo "FAIL: lock still held by $(holder) $ended"
        exit 1
      fi
      sleep "$POLL"
    done
    ;;
  release)
    [ -n "$name" ] || { echo "usage: release-lock.sh release {name}" >&2; exit 2; }
    rm -f "$common/factory-release-wait.$name"
    if [ "$(holder)" = "$name" ]; then rm -rf "$lock"; echo "OK: lock released"; else echo "OK: not held by $name"; fi
    ;;
  status)
    if [ -d "$lock" ]; then echo "held by $(holder)"; else echo free; fi
    ;;
  *) echo "usage: release-lock.sh acquire {name} [max-minutes [until-epoch [until-reason]]] | release {name} | status" >&2; exit 2 ;;
esac
