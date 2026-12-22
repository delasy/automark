#!/usr/bin/env bash

set -euo pipefail
shopt -s nullglob

cd "$(dirname "${BASH_SOURCE[0]}")/.."

summaries=(.turbo/runs/*.json)
if [ "${#summaries[@]}" -eq 0 ]; then
  echo "No turbo run summary, so .turbo/cache is left as restored"
  exit 0
fi

hashes=$(jq -r '.tasks[].hash' "${summaries[@]}")
declare -A used=()
for hash in $hashes; do used[$hash]=1; done

stale=()
kept=0
for entry in .turbo/cache/*; do
  [ -f "$entry" ] || continue
  name=${entry##*/}
  hash=${name%%[-.]*}
  if [ -n "$hash" ] && [ -n "${used[$hash]:-}" ]; then
    kept=$((kept + 1))
  else
    stale+=("$entry")
  fi
done

if [ "$kept" -eq 0 ]; then
  echo "No .turbo/cache file matches this run's task hashes, so it is left as restored"
  exit 0
fi

if [ "${#stale[@]}" -gt 0 ]; then
  printf '%s\0' "${stale[@]}" | xargs -0 rm -f --
fi
echo "Kept $kept .turbo/cache files and removed ${#stale[@]}"
