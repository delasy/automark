#!/usr/bin/env bash

set -euo pipefail

: "${D1_DATABASE_ID:?D1_DATABASE_ID is required}"
: "${KV_CACHE_ID:?KV_CACHE_ID is required}"

d1_placeholder_id="00000000-0000-0000-0000-000000000000"
kv_placeholder_id="00000000000000000000000000000000"

cd "$(dirname "${BASH_SOURCE[0]}")/.."

patch_placeholder() {
  local kind="$1" placeholder="$2" real_id="$3"
  local configs

  mapfile -t configs < <(git ls-files -z '*wrangler.jsonc' | xargs -0 -r grep -l "$placeholder" || true)

  if [ "${#configs[@]}" -eq 0 ]; then
    echo "no wrangler config carries the $kind placeholder id $placeholder" >&2
    exit 1
  fi

  for config in "${configs[@]}"; do
    sed -i "s/$placeholder/$real_id/g" "$config"
    echo "pointed $config at $kind $real_id"
  done
}

patch_placeholder D1 "$d1_placeholder_id" "$D1_DATABASE_ID"
patch_placeholder KV "$kv_placeholder_id" "$KV_CACHE_ID"
