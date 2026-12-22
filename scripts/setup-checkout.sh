#!/usr/bin/env bash

set -euo pipefail

log() { printf '[setup] %s\n' "$*" >&2; }

usage() {
  cat >&2 <<'EOF'
Usage:
  scripts/setup-checkout.sh new                    set up a new worktree (scripts/worktree.sh)
  scripts/setup-checkout.sh catch-up <from> <to>   catch up after HEAD moved from <from> to <to> (scripts/sync-main.sh)
Progress goes to stderr; a failing step prints "FAIL: <step>" on stdout and exits 1.
EOF
}

step() {
  local label=$1
  shift
  log "$label"
  "$@" >&2 || { printf 'FAIL: %s\n' "$label"; exit 1; }
}

install_deps() { step install ./dx.sh bun install --frozen-lockfile; }
generate_client() { step db:generate ./dx.sh bun run --cwd packages/db db:generate; }
build_packages() {
  step "package build" ./dx.sh bun run turbo run build --filter='./packages/*' --filter='@automark/api^...'
}
migrate_db() { step migrate ./dx.sh bun run --cwd packages/db db:migrate:dev; }

set_up_new() {
  local environment

  if [ "${AUTOMARK_WT_SKIP_INSTALL:-0}" = 1 ]; then
    log "AUTOMARK_WT_SKIP_INSTALL=1; skipping dependencies, the package build, Playwright and the local database"
  else
    install_deps
    generate_client
    build_packages
    step "Playwright Chromium" ./dx.sh bun run --cwd apps/web playwright install chromium
    if [ "${AUTOMARK_WT_SKIP_DB:-0}" = 1 ]; then
      log "AUTOMARK_WT_SKIP_DB=1; skipping the local database"
    else
      migrate_db
      step seed ./dx.sh bun run --cwd packages/db db:seed
    fi
  fi

  if [ "${AUTOMARK_WT_SKIP_TF:-0}" = 1 ]; then
    log "AUTOMARK_WT_SKIP_TF=1; skipping Terraform initialization"
    return
  fi
  for environment in dev prod; do
    step "terraform init ($environment)" ./dx.sh terraform \
      -chdir="packages/iac/environments/$environment" init -backend=false -input=false -no-color
  done
}

catch_up() {
  local changed reinstall=0
  changed=$(git diff --name-only "$1" "$2")
  if grep -qE '^(bun\.lock|bunfig\.toml|patches/.+)$' <<<"$changed"; then reinstall=1; fi
  if [ "$reinstall" = 1 ]; then install_deps; fi
  if [ "$reinstall" = 1 ] || grep -q '^packages/db/' <<<"$changed"; then generate_client; fi
  if [ "$reinstall" = 1 ] || grep -q '^packages/' <<<"$changed"; then build_packages; fi
  if grep -qE '(^|/)migrations/[^/]+\.sql$' <<<"$changed"; then migrate_db; fi
}

cd "$(git rev-parse --show-toplevel)"

case "${1:-}:$#" in
  new:1) set_up_new ;;
  catch-up:3) catch_up "$2" "$3" ;;
  *) usage; exit 2 ;;
esac
