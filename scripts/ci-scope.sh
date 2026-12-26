#!/usr/bin/env bash
set -uo pipefail

usage() {
  echo "usage: ci-scope.sh --base <ref> --head <ref>" >&2
  exit 2
}

resolved_base=

all_true_and_exit() {
  printf 'e2e=true\nunit=true\ndeploy=true\nbase=%s\n' "$resolved_base"
  exit 0
}

skipped_by_both() {
  case "$1" in
    .claude/* | docs/* | scripts/* | .github/*) return 0 ;;
    README.md | */README.md | CLAUDE.md | LICENSE | ICLA.md | CCLA.md | CONTRIBUTING.md) return 0 ;;
    Dockerfile.dev | docker-compose.yml | docker-compose.external.yml | dx.sh | .gitignore) return 0 ;;
    packages/iac/*) return 0 ;;
  esac
  return 1
}

skips_e2e() {
  case "$1" in
    *.test.ts | *.test.tsx) return 0 ;;
  esac
  skipped_by_both "$1"
}

is_media() {
  case "$1" in
    *.png | *.jpg | *.jpeg | *.webp | *.gif | *.avif | *.svg | *.ico | *.mp4 | *.webm | *.mov) return 0 ;;
  esac
  return 1
}

skips_unit() {
  case "$1" in
    *.test.ts | *.test.tsx) return 1 ;;
    *.md | *.mdx | apps/web/tests/*) return 0 ;;
    apps/web/public/*) is_media "$1" && return 0 ;;
  esac
  skipped_by_both "$1"
}

skips_deploy() {
  case "$1" in
    .github/workflows/main.yml) return 1 ;;
    scripts/ci-reuse.sh | scripts/patch-cloudflare-wrangler-configs.sh) return 1 ;;
    scripts/prune-web-incremental-cache.sh) return 1 ;;
    .claude/* | docs/* | README.md | CLAUDE.md | scripts/* | .github/*) return 0 ;;
    LICENSE | ICLA.md | CCLA.md | CONTRIBUTING.md) return 0 ;;
    packages/iac/assets/*) return 0 ;;
    Dockerfile.dev | docker-compose.yml | docker-compose.external.yml | dx.sh | .gitignore | .husky/* | lint-staged.config.ts) return 0 ;;
    .jscpd.json | prettier.config.ts | .prettierignore) return 0 ;;
    *.test.ts | *.test.tsx) return 0 ;;
  esac
  [[ "$1" =~ ^(apps|packages)/[^/]+/tests/ ]]
}

[ "$#" -gt 0 ] || usage
base=
head=
while [ "$#" -ge 2 ]; do
  case "$1" in
    --base) base=$2 ;;
    --head) head=$2 ;;
    *) usage ;;
  esac
  shift 2
done
[ "$#" -eq 0 ] || usage

[ -n "$base" ] && [ -n "$head" ] || all_true_and_exit
paths=$(git diff --name-only --no-renames "$base...$head") || all_true_and_exit
resolved_base=$(git rev-parse --verify --quiet "$base^{commit}")
[ -n "$paths" ] || all_true_and_exit

e2e=false
unit=false
deploy=false
while IFS= read -r path; do
  case "$path" in
    .github/workflows/ci.yml | .github/workflows/ci-scope.yml | .github/workflows/e2e.yml | .github/workflows/nightly.yml | .github/actions/*) all_true_and_exit ;;
    scripts/ci-scope.sh | scripts/ci-test-select.ts | packages/db/scripts/parse-shape.ts) all_true_and_exit ;;
  esac
  skips_e2e "$path" || e2e=true
  skips_unit "$path" || unit=true
  skips_deploy "$path" || deploy=true
done <<<"$paths"

printf 'e2e=%s\nunit=%s\ndeploy=%s\nbase=%s\n' "$e2e" "$unit" "$deploy" "$resolved_base"
