#!/usr/bin/env bash

# Renames this template (Acme, @acme/*, acme.example) to your product and gives it its own
# dev ports. Run it once, from the host, right after cloning:
#
#   scripts/init-project.sh <slug> "<Brand Name>" <domain> [--port-base N]

set -euo pipefail

readonly SELF=scripts/init-project.sh
readonly PORT_FILES=(
  scripts/port-offset.sh
  apps/web/tests/support/port-bases.ts
  packages/iac/environments/dev/variables.tf
  README.md
)

fatal() { printf 'init-project: %s\n' "$*" >&2; exit 1; }

is_port_file() {
  local candidate
  for candidate in "${PORT_FILES[@]}"; do
    [ "$candidate" != "$1" ] || return 0
  done
  return 1
}

usage() {
  cat >&2 <<'EOF'
Usage: scripts/init-project.sh <slug> "<Brand Name>" <domain> [--port-base N]

  slug         lowercase package scope and resource prefix, e.g. my-app (@my-app/web, my-app-prod)
  Brand Name   the product name shown to users, e.g. "My App"
  domain       the production apex domain, e.g. my-app.com (app, api. and cdn. live on it)
  --port-base  the main checkout's web port; api, state Worker and inspectors take +1000..+4000
               and worktrees add 100-999. Defaults to a value derived from the slug.
EOF
  exit 2
}

default_port_base() {
  local sum
  sum=$(printf '%s' "$1" | cksum | cut -d' ' -f1)
  # 15010..27760 in steps of 10: above the usual dev ports (3000-15000), and with the
  # 4999-port span every port stays below the Linux and macOS ephemeral ranges (32768+).
  printf '%s\n' $((15010 + (sum % 1276) * 10))
}

file_list() {
  git grep --untracked -I -l -z -E "$1" -- . \
    ":(exclude)$SELF" ":(exclude)bun.lock" ":(exclude).worktrees" ":(exclude).claude/worktrees" \
    || true
}

slug="" brand="" domain="" port_base=""
positional=()
while [ "$#" -gt 0 ]; do
  case "$1" in
    --port-base) [ "$#" -ge 2 ] || usage; port_base=$2; shift 2 ;;
    --port-base=*) port_base=${1#*=}; shift ;;
    -h | --help) usage ;;
    -*) fatal "unknown option $1" ;;
    *) positional+=("$1"); shift ;;
  esac
done
[ "${#positional[@]}" -eq 3 ] || usage
slug=${positional[0]} brand=${positional[1]} domain=${positional[2]}

[[ "$slug" =~ ^[a-z][a-z0-9]*(-[a-z0-9]+)*$ ]] && [ "${#slug}" -le 30 ] \
  || fatal "slug '$slug' must be lowercase letters, digits and single hyphens, start with a letter, at most 30 characters"
[ "$slug" != acme ] || fatal "pick a slug other than acme"
[[ "$brand" =~ ^[A-Za-z0-9]([A-Za-z0-9 .-]*[A-Za-z0-9.])?$ ]] && [ "${#brand}" -le 40 ] \
  || fatal "brand '$brand' may use letters, digits, spaces, dots and hyphens, at most 40 characters"
[[ "$domain" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] && [ "${#domain}" -le 200 ] \
  || fatal "domain '$domain' must be a lowercase hostname such as my-app.com"
[ -n "$port_base" ] || port_base=$(default_port_base "$slug")
[[ "$port_base" =~ ^[1-9][0-9]*$ ]] && [ "$port_base" -ge 1024 ] && [ $((port_base + 4999)) -le 65535 ] \
  || fatal "--port-base must be an integer from 1024 to 60536"

command -v git >/dev/null 2>&1 || fatal "git not on PATH"
command -v perl >/dev/null 2>&1 || fatal "perl not on PATH"
root=$(git rev-parse --show-toplevel 2>/dev/null) || fatal "run this inside the template's git checkout"
cd "$root"
[ -f "$SELF" ] || fatal "$SELF not found under $root"

git grep --untracked -I -q -F '@acme/' -- . ":(exclude)$SELF" ":(exclude)bun.lock" \
  || fatal "no @acme/ is left, so this checkout is already initialized; refusing to run twice"

IFS=- read -r -a parts <<<"$slug"
pascal=""
for part in "${parts[@]}"; do
  pascal+="$(printf '%s' "${part:0:1}" | tr '[:lower:]' '[:upper:]')${part:1}"
done
INIT_SLUG=$slug
INIT_SNAKE=${slug//-/_}
INIT_UPPER=$(printf '%s' "$INIT_SNAKE" | tr '[:lower:]' '[:upper:]')
INIT_PASCAL=$pascal
INIT_CAMEL="${parts[0]}${pascal:${#parts[0]}}"
INIT_BRAND=$brand
INIT_DOMAIN=$domain
INIT_PORT_BASE=$port_base
export INIT_SLUG INIT_SNAKE INIT_UPPER INIT_PASCAL INIT_CAMEL INIT_BRAND INIT_DOMAIN INIT_PORT_BASE

# Identifier-shaped matches keep code valid: AcmeService -> MyAppService, acmeUserId -> myAppUserId,
# ACME_UID -> MY_APP_UID, c_acme -> c_my_app, and in JS/TS a bare acme outside a path, domain or
# string start (const acme, acme.MAX) -> myApp. A standalone Acme is the brand, any other acme the slug.
# shellcheck disable=SC2016 # perl expands these, not the shell
readonly NAME_RULES='s{(\@acme/)|(acme\.example)|\b(Acme)\b|(Acme)|(ACME)|(acme)(?=[A-Z0-9])|(?<=_)(acme)|(acme)(?=_)|(?<![-./@:\x22\x27\x60])(acme)(?!-)|(acme)}{
  defined $1 ? "\@$ENV{INIT_SLUG}/"
  : defined $2 ? $ENV{INIT_DOMAIN}
  : defined $3 ? $ENV{INIT_BRAND}
  : defined $4 ? $ENV{INIT_PASCAL}
  : defined $5 ? $ENV{INIT_UPPER}
  : defined $6 ? $ENV{INIT_CAMEL}
  : (defined $7 || defined $8) ? $ENV{INIT_SNAKE}
  : defined $9 && $ENV{INIT_CODE} ? $ENV{INIT_CAMEL}
  : $ENV{INIT_SLUG}
}ge'
# shellcheck disable=SC2016
readonly PATH_RULES='s{(Acme)|(ACME)|(acme)(?=[A-Z0-9])|(?<=_)(acme)|(acme)(?=_)|(acme)}{
  defined $1 ? $ENV{INIT_PASCAL}
  : defined $2 ? $ENV{INIT_UPPER}
  : defined $3 ? $ENV{INIT_CAMEL}
  : (defined $4 || defined $5) ? $ENV{INIT_SNAKE}
  : $ENV{INIT_SLUG}
}ge'
# shellcheck disable=SC2016
readonly PORT_RULES='s{((?:localhost|127\.0\.0\.1):|WEB_PORT:-)2([1-5])000(?![0-9])}{$1 . ($ENV{INIT_PORT_BASE} + ($2 - 1) * 1000)}ge'
# shellcheck disable=SC2016
readonly BARE_PORT_RULES='s{(?<![0-9])2([1-5])000(?![0-9])}{$ENV{INIT_PORT_BASE} + ($1 - 1) * 1000}ge'

edited=0
while IFS= read -r -d '' file; do
  [ -f "$file" ] && [ ! -L "$file" ] || continue
  case "$file" in
    *.ts | *.tsx | *.js | *.jsx | *.mjs | *.cjs | *.mts | *.cts) INIT_CODE=1 ;;
    *) INIT_CODE="" ;;
  esac
  INIT_CODE=$INIT_CODE perl -pi -e "$NAME_RULES" -- "$file"
  edited=$((edited + 1))
done < <(file_list 'acme|Acme|ACME')

while IFS= read -r -d '' file; do
  [ -f "$file" ] && [ ! -L "$file" ] || continue
  is_port_file "$file" || perl -pi -e "$PORT_RULES" -- "$file"
done < <(file_list '(localhost|127\.0\.0\.1):2[1-5]000([^0-9]|$)|WEB_PORT:-2[1-5]000')

for file in "${PORT_FILES[@]}"; do
  if [ -f "$file" ]; then
    perl -pi -e "$BARE_PORT_RULES" -- "$file"
  fi
done

renamed=0
while IFS= read -r -d '' path; do
  case "$path" in *[Aa][Cc][Mm][Ee]*) ;; *) continue ;; esac
  [ -e "$path" ] || [ -L "$path" ] || continue
  target=$(printf '%s' "$path" | perl -pe "$PATH_RULES")
  [ ! -e "$target" ] || fatal "cannot rename $path: $target already exists"
  mkdir -p "$(dirname "$target")"
  mv "$path" "$target"
  rmdir -p "$(dirname "$path")" 2>/dev/null || true
  renamed=$((renamed + 1))
done < <(git ls-files -z --cached --others --exclude-standard -- . \
  ":(exclude)$SELF" ":(exclude).worktrees" ":(exclude).claude/worktrees")

old_container=""
if command -v docker >/dev/null 2>&1 \
  && docker ps -a --format '{{.Names}}' 2>/dev/null | grep -q '^acme-main-dev-1$'; then
  old_container=yes
fi

cat <<EOF
Initialized $brand: @$slug/*, $domain, dev ports from $port_base.
Rewrote the names in $edited files and renamed $renamed paths; bun.lock is left for bun install to regenerate.

Next steps:
  1. Review the change: git status && git diff --stat
  2. Install, which rewrites bun.lock for @$slug/*: ./dx.sh bun install
  3. Create the env files: cp apps/api/.env.example apps/api/.env && cp apps/web/.env.example apps/web/.env
  4. Build the database package, then migrate and seed the local D1:
       ./dx.sh bun run turbo run build --filter=@$slug/db
       ./dx.sh bun run --cwd packages/db db:migrate:dev
       ./dx.sh bun run --cwd packages/db db:seed
  5. Start everything: ./dx.sh bun run dev, then open http://localhost:$port_base
  6. Commit: git add -A && git commit -m "Initialize $brand"
  7. Replace the placeholder logo, favicon and Open Graph image, then work through the
     production checklist in README.md.
EOF
if [ -n "$old_container" ]; then
  printf '\nA container named acme-main-dev-1 exists. If this checkout started it before the rename, remove it:\n  docker compose -p acme-main down\n'
fi
