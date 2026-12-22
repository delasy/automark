#!/usr/bin/env bash

set -euo pipefail

usage() {
  echo "usage: prune-web-incremental-cache.sh <local|remote>" >&2
  exit 2
}

[ "$#" -eq 1 ] || usage

case "$1" in
  local | remote) target="--$1" ;;
  *) usage ;;
esac

cd "$(dirname "${BASH_SOURCE[0]}")/../apps/web"

binding="NEXT_INC_CACHE_KV"
prefix="incremental-cache/"
live_prefix="$prefix$(cat .next/BUILD_ID)/"
work_dir=$(mktemp -d)
trap 'rm -rf "$work_dir"' EXIT

bun run wrangler kv key list --binding "$binding" --prefix "$prefix" "$target" > "$work_dir/keys.json"

live_count=$(jq --arg live "$live_prefix" '[.[].name | select(startswith($live))] | length' "$work_dir/keys.json")

if [ "$live_count" -eq 0 ]; then
  echo "no $binding key starts with $live_prefix, so the live build's cache is missing; pruning nothing" >&2
  exit 1
fi

jq --arg live "$live_prefix" '[.[].name | select(startswith($live) | not)]' "$work_dir/keys.json" > "$work_dir/stale.json"
stale_count=$(jq length "$work_dir/stale.json")

if [ "$stale_count" -gt 0 ]; then
  bun run wrangler kv bulk delete "$work_dir/stale.json" --binding "$binding" "$target" --force
fi

echo "kept $live_count keys under $live_prefix, pruned $stale_count from older builds"
