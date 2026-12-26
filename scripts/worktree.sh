#!/usr/bin/env bash

set -Eeuo pipefail

log() { printf '[worktree] %s\n' "$*" >&2; }
warn() { log "WARN: $*"; }
fatal() { log "FATAL: $*"; exit 1; }

usage() {
  cat <<'EOF'
Usage:
  scripts/worktree.sh create <name>
  scripts/worktree.sh adopt [path]
  scripts/worktree.sh remove <name> [--force]
  scripts/worktree.sh list
  scripts/worktree.sh gc
EOF
}

COMMAND=${1:-help}

case "$COMMAND" in
  help | -h | --help)
    usage
    exit 0
    ;;
  create | adopt | remove | list | gc) shift ;;
  *) usage >&2; exit 2 ;;
esac

command -v git >/dev/null 2>&1 || fatal "git not on PATH"
command -v jq >/dev/null 2>&1 || fatal "jq not on PATH"
[ "${DX_NATIVE:-0}" != 1 ] || docker() { :; }

CONTEXT_ROOT=$(git -C "$PWD" rev-parse --show-toplevel 2>/dev/null) \
  || fatal "run this command from a repository checkout"
GIT_COMMON_DIR=$(git -C "$CONTEXT_ROOT" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) \
  || fatal "could not resolve the shared Git directory"

MAIN_ROOT=$(CDPATH='' cd -P -- "$(dirname "$GIT_COMMON_DIR")" && pwd -P)
WORKTREE_PARENT="$MAIN_ROOT/.worktrees"
ADOPT_PARENT="$MAIN_ROOT/.claude/worktrees"
ADOPT_PREFIX=cw-
OWNERSHIP_DIR="$WORKTREE_PARENT/.managed"
LOCK_DIR="$OWNERSHIP_DIR/.lock"
BASE_BRANCH=main
BASE_REMOTE_REF="refs/remotes/origin/$BASE_BRANCH"
LOCK_HELD=0
LOCK_WAIT_SECONDS=${HUGLEAD_WT_LOCK_WAIT:-600}
ENV_FILES=(apps/api/.env apps/web/.env)

# shellcheck source=scripts/port-offset.sh
. "$(dirname -- "${BASH_SOURCE[0]}")/port-offset.sh"

PORT_BASES=()
for step in "${DEV_PORT_STEPS[@]}"; do PORT_BASES+=($((DEV_PORT_BASE + step))); done

resource_name() {
  printf '%s\n' "$1" | LC_ALL=C tr '[:upper:]' '[:lower:]' | tr '-' '_'
}

validate_name() {
  [[ "$1" =~ ^[A-Za-z0-9][A-Za-z0-9-]{0,63}$ ]] \
    || fatal "name '$1' must match [A-Za-z0-9][A-Za-z0-9-]{0,63}"
}

valid_name() {
  [[ "$1" =~ ^[A-Za-z0-9][A-Za-z0-9-]{0,63}$ ]]
}

is_main_resource() {
  [ "$(resource_name "$1")" = main ]
}

slug_is_adopted() {
  case "$1" in "$ADOPT_PREFIX"?*) return 0 ;; *) return 1 ;; esac
}

slug_base() {
  printf '%s\n' "${1#"$ADOPT_PREFIX"}"
}

slug_parent() {
  if slug_is_adopted "$1"; then
    printf '%s\n' "$ADOPT_PARENT"
  else
    printf '%s\n' "$WORKTREE_PARENT"
  fi
}

worktree_path() {
  printf '%s/%s\n' "$(slug_parent "$1")" "$(slug_base "$1")"
}

branch_name() {
  if slug_is_adopted "$1"; then
    printf 'claude/%s\n' "$(slug_base "$1")"
  else
    printf 'worktree-%s\n' "$1"
  fi
}

ownership_file() {
  printf '%s/%s.json\n' "$OWNERSHIP_DIR" "$1"
}

assert_layout_physical() {
  local resolved

  case "$WORKTREE_PARENT" in
    "$MAIN_ROOT"/*) ;;
    *) fatal "worktree root must be strictly beneath the physical repository root" ;;
  esac

  [ ! -L "$WORKTREE_PARENT" ] \
    || fatal "'$WORKTREE_PARENT' is a symlink; refusing worktree operations"

  if [ -e "$WORKTREE_PARENT" ]; then
    [ -d "$WORKTREE_PARENT" ] \
      || fatal "'$WORKTREE_PARENT' exists but is not a directory"
    resolved=$(CDPATH='' cd -P -- "$WORKTREE_PARENT" && pwd -P) \
      || fatal "could not resolve '$WORKTREE_PARENT'"
    [ "$resolved" = "$WORKTREE_PARENT" ] \
      || fatal "'$WORKTREE_PARENT' resolves outside its expected physical path"
  fi

  case "$ADOPT_PARENT" in
    "$MAIN_ROOT"/*) ;;
    *) fatal "adopt root must be strictly beneath the physical repository root" ;;
  esac

  [ ! -L "$ADOPT_PARENT" ] \
    || fatal "'$ADOPT_PARENT' is a symlink; refusing worktree operations"

  if [ -e "$ADOPT_PARENT" ]; then
    [ -d "$ADOPT_PARENT" ] \
      || fatal "'$ADOPT_PARENT' exists but is not a directory"
    resolved=$(CDPATH='' cd -P -- "$ADOPT_PARENT" && pwd -P) \
      || fatal "could not resolve '$ADOPT_PARENT'"
    [ "$resolved" = "$ADOPT_PARENT" ] \
      || fatal "'$ADOPT_PARENT' resolves outside its expected physical path"
  fi

  [ ! -L "$OWNERSHIP_DIR" ] \
    || fatal "'$OWNERSHIP_DIR' is a symlink; refusing worktree operations"

  if [ -e "$OWNERSHIP_DIR" ]; then
    [ -d "$OWNERSHIP_DIR" ] \
      || fatal "'$OWNERSHIP_DIR' exists but is not a directory"
    resolved=$(CDPATH='' cd -P -- "$OWNERSHIP_DIR" && pwd -P) \
      || fatal "could not resolve '$OWNERSHIP_DIR'"
    [ "$resolved" = "$OWNERSHIP_DIR" ] \
      || fatal "'$OWNERSHIP_DIR' resolves outside its expected physical path"
  fi
}

ensure_layout() {
  assert_layout_physical
  mkdir -p "$OWNERSHIP_DIR"
  assert_layout_physical
}

target_is_safe() {
  local name=$1 target resolved parent

  parent=$(slug_parent "$name")
  target=$(worktree_path "$name")

  case "$target" in
    "$parent"/*) ;;
    *) return 1 ;;
  esac

  [ ! -L "$target" ] || return 1

  if [ -e "$target" ]; then
    [ -d "$target" ] || return 1
    resolved=$(CDPATH='' cd -P -- "$target" 2>/dev/null && pwd -P) || return 1
    [ "$resolved" = "$target" ] || return 1
  fi
}

assert_target_safe() {
  target_is_safe "$1" \
    || fatal "managed target for '$1' is not a physical directory strictly beneath '$(slug_parent "$1")'"
}

acquire_lock() {
  local owner stale waited=0 announced=0

  ensure_layout

  while ! mkdir "$LOCK_DIR" 2>/dev/null; do
    owner=$(cat "$LOCK_DIR/pid" 2>/dev/null || true)

    if [[ "$owner" =~ ^[0-9]+$ ]] && kill -0 "$owner" 2>/dev/null; then
      [ "$waited" -lt "$LOCK_WAIT_SECONDS" ] \
        || fatal "ownership registry at '$LOCK_DIR' stayed busy for ${LOCK_WAIT_SECONDS}s; retry after the active operation finishes"

      if [ "$announced" = "0" ]; then
        log "waiting for the ownership registry held by process $owner"
        announced=1
      fi

      sleep 2
      waited=$((waited + 2))
      continue
    fi

    [ -n "$owner" ] \
      || fatal "ownership registry lock has no verifiable owner; inspect '$LOCK_DIR' before retrying"

    stale="$OWNERSHIP_DIR/.lock.stale.$$"

    if ! mv -- "$LOCK_DIR" "$stale" 2>/dev/null || ! mkdir "$LOCK_DIR" 2>/dev/null; then
      [ ! -e "$stale" ] && [ ! -L "$stale" ] \
        || { rm -f "$stale/pid" 2>/dev/null || true; rmdir "$stale" 2>/dev/null || true; }
      fatal "ownership registry lock changed during stale-owner recovery; retry"
    fi

    rm -f "$stale/pid" 2>/dev/null || true

    if [ -L "$stale" ]; then
      rm -f "$stale"
    else
      rmdir "$stale" 2>/dev/null \
        || warn "left nonempty stale lock evidence at '$stale'"
    fi

    log "recovered ownership registry lock from exited process $owner"
    break
  done

  LOCK_HELD=1
  printf '%s\n' "$$" > "$LOCK_DIR/pid"
  trap release_lock EXIT
}

release_lock() {
  if [ "$LOCK_HELD" = "1" ]; then
    rm -f "$LOCK_DIR/pid"
    rmdir "$LOCK_DIR" 2>/dev/null || true
    LOCK_HELD=0
  fi
}

registered_path_for_branch() {
  local branch=$1 list

  list=$(git -C "$MAIN_ROOT" worktree list --porcelain) || return 1
  awk -v wanted="refs/heads/$branch" '
    $1 == "worktree" { path = substr($0, 10) }
    $1 == "branch" && $2 == wanted { print path; exit }
  ' <<<"$list"
}

registered_branch_for_path() {
  local wanted_path=$1 list

  list=$(git -C "$MAIN_ROOT" worktree list --porcelain) || return 1
  awk -v wanted="$wanted_path" '
    $1 == "worktree" { path = substr($0, 10) }
    $1 == "branch" && path == wanted { sub("refs/heads/", "", $2); print $2; exit }
  ' <<<"$list"
}

fetch_base_commit() {
  log "fetching origin/$BASE_BRANCH"
  git -C "$MAIN_ROOT" fetch --quiet --no-write-fetch-head origin \
    "+refs/heads/$BASE_BRANCH:$BASE_REMOTE_REF" >&2 \
    || warn "could not fetch origin/$BASE_BRANCH; using the last fetched copy, which may be stale"
  git -C "$MAIN_ROOT" rev-parse --verify --quiet "$BASE_REMOTE_REF^{commit}"
}

exclude_asset_branches() {
  local refspec='^refs/heads/factory-assets/*' configured
  configured=$(git -C "$MAIN_ROOT" config --get-all remote.origin.fetch || true)
  grep -qxF -- "$refspec" <<<"$configured" && return 0
  git -C "$MAIN_ROOT" config --add remote.origin.fetch "$refspec" \
    || warn "could not keep factory-assets branches out of plain fetches"
}

commits_ahead() {
  local branch=$1 bases=("$BASE_BRANCH")

  if git -C "$MAIN_ROOT" show-ref --verify --quiet "$BASE_REMOTE_REF"; then
    bases+=("$BASE_REMOTE_REF")
  fi

  git -C "$MAIN_ROOT" rev-list --count "$branch" --not "${bases[@]}"
}

clear_record() {
  REC_FILE=
  REC_STATUS=
  REC_NAME=
  REC_PATH=
  REC_BRANCH=
  REC_RESOURCE=
  REC_COMPOSE_PROJECT=
  REC_COMPOSE_OWNED=
  REC_BRANCH_STATE=
  REC_COLLECTION_BRANCH_OID=
  REC_PORT_OFFSET=
  REC_WEB_PORT=
  REC_API_PORT=
}

load_ownership_record() {
  local name=$1 file expected_path expected_branch expected_resource
  local expected_project row

  clear_record
  valid_name "$name" || return 2
  file=$(ownership_file "$name")
  [ ! -L "$file" ] || return 2
  [ -f "$file" ] || return 1

  jq -e '
    [
      .version == 3,
      (.status | type == "string"),
      (.name | type == "string"),
      (.path | type == "string"),
      (.branch | type == "string"),
      (.resource | type == "string"),
      (.compose_project | type == "string"),
      (.compose_owned | type == "boolean"),
      (.branch_state | type == "string"),
      ((.collection_branch_oid == null) or
        (.collection_branch_oid | type == "string")),
      (.port_offset | type == "number"),
      (.web_port | type == "number"),
      (.api_port | type == "number")
    ] | all
  ' "$file" >/dev/null 2>&1 || return 2

  row=$(jq -r '[.status, .name, .path, .branch, .resource, .compose_project,
    (.compose_owned | tostring), .branch_state,
    (.collection_branch_oid // "-"),
    (.port_offset | tostring), (.web_port | tostring),
    (.api_port | tostring)] | @tsv' "$file") || return 2

  IFS=$'\t' read -r REC_STATUS REC_NAME REC_PATH REC_BRANCH REC_RESOURCE \
    REC_COMPOSE_PROJECT REC_COMPOSE_OWNED \
    REC_BRANCH_STATE REC_COLLECTION_BRANCH_OID \
    REC_PORT_OFFSET REC_WEB_PORT REC_API_PORT <<< "$row"

  [ "$REC_COLLECTION_BRANCH_OID" != "-" ] || REC_COLLECTION_BRANCH_OID=
  REC_FILE=$file

  expected_path=$(worktree_path "$name")
  expected_branch=$(branch_name "$name")
  expected_resource=$(resource_name "$name")
  expected_project="huglead-$expected_resource"

  case "$REC_STATUS" in ready | creating | failed | removing | collecting) ;; *) return 2 ;; esac
  [ "$REC_NAME" = "$name" ] || return 2
  [ "$REC_PATH" = "$expected_path" ] || return 2
  [ "$REC_BRANCH" = "$expected_branch" ] || return 2
  [ "$REC_RESOURCE" = "$expected_resource" ] || return 2
  [ "$REC_COMPOSE_PROJECT" = "$expected_project" ] || return 2
  case "$REC_COMPOSE_OWNED" in true | false) ;; *) return 2 ;; esac
  case "$REC_BRANCH_STATE" in present | delete-pending | deleted) ;; *) return 2 ;; esac
  [[ "$REC_PORT_OFFSET" =~ ^[0-9]+$ ]] || return 2
  [[ "$REC_WEB_PORT" =~ ^[0-9]+$ ]] || return 2
  [[ "$REC_API_PORT" =~ ^[0-9]+$ ]] || return 2
  [ "$REC_PORT_OFFSET" -ge "$PORT_OFFSET_MIN" ] || return 2
  [ "$REC_PORT_OFFSET" -lt $((PORT_OFFSET_MIN + PORT_OFFSET_SPAN)) ] || return 2
  [ "$REC_WEB_PORT" -eq $((DEV_PORT_BASE + REC_PORT_OFFSET)) ] || return 2
  [ "$REC_API_PORT" -eq $((DEV_PORT_BASE + 1000 + REC_PORT_OFFSET)) ] || return 2

  case "$REC_BRANCH_STATE" in
    present)
      [ -z "$REC_COLLECTION_BRANCH_OID" ] || return 2
      [ "$REC_STATUS" != "collecting" ] || return 2
      ;;
    delete-pending | deleted)
      [[ "$REC_COLLECTION_BRANCH_OID" =~ ^[0-9a-fA-F]{40}([0-9a-fA-F]{24})?$ ]] \
        || return 2
      case "$REC_STATUS" in collecting | removing | failed) ;; *) return 2 ;; esac
      ;;
  esac

  [ "$REC_STATUS" != "ready" ] || [ "$REC_BRANCH_STATE" = "present" ] || return 2
  target_is_safe "$name" || return 2
}

write_create_record() {
  local status=$1 file temp

  file=$(ownership_file "$CREATE_NAME")
  temp="$OWNERSHIP_DIR/.${CREATE_NAME}.$$.tmp"

  jq -n \
    --arg status "$status" \
    --arg name "$CREATE_NAME" \
    --arg path "$CREATE_PATH" \
    --arg branch "$CREATE_BRANCH" \
    --arg resource "$CREATE_RESOURCE" \
    --arg compose_project "$CREATE_COMPOSE_PROJECT" \
    --argjson port_offset "$CREATE_PORT_OFFSET" \
    --argjson web_port "$CREATE_WEB_PORT" \
    --argjson api_port "$CREATE_API_PORT" \
    '{
      version: 3,
      status: $status,
      name: $name,
      path: $path,
      branch: $branch,
      resource: $resource,
      compose_project: $compose_project,
      compose_owned: false,
      branch_state: "present",
      collection_branch_oid: null,
      port_offset: $port_offset,
      web_port: $web_port,
      api_port: $api_port
    }' > "$temp"

  chmod 600 "$temp"
  mv "$temp" "$file"
}

set_record_status() {
  local file=$1 status=$2 temp

  temp="${file}.$$.tmp"

  jq --arg status "$status" '.status = $status' "$file" > "$temp"
  chmod 600 "$temp"
  mv "$temp" "$file"
}

set_record_compose_owned() {
  local file=$1 temp

  temp="${file}.$$.tmp"
  jq '.compose_owned = true' "$file" > "$temp"
  chmod 600 "$temp"
  mv "$temp" "$file"
}

set_record_collection() {
  local file=$1 status=$2 branch_state=$3 branch_oid=$4 temp

  case "$status" in collecting | removing | failed) ;; *) return 1 ;; esac
  case "$branch_state" in delete-pending | deleted) ;; *) return 1 ;; esac
  [[ "$branch_oid" =~ ^[0-9a-fA-F]{40}([0-9a-fA-F]{24})?$ ]] || return 1
  temp="${file}.$$.tmp"

  jq --arg status "$status" --arg branch_state "$branch_state" \
    --arg branch_oid "$branch_oid" \
    '.status = $status | .branch_state = $branch_state |
      .collection_branch_oid = $branch_oid' "$file" > "$temp"

  chmod 600 "$temp"
  mv "$temp" "$file"
}

assert_all_records_valid() {
  local file name result

  for file in "$OWNERSHIP_DIR"/*.json; do
    [ -e "$file" ] || [ -L "$file" ] || continue
    name=$(basename "$file" .json)

    if load_ownership_record "$name"; then
      continue
    else
      result=$?
    fi

    [ "$result" = "1" ] \
      || fatal "ownership record '$file' is malformed; repair or remove it before creating a worktree"
  done
}

assert_no_path_collision() {
  local name=$1 wanted=$2 target=$3 parent=$4 prefix=$5 existing path

  for path in "$parent"/*; do
    [ -e "$path" ] || [ -L "$path" ] || continue
    [ "$path" = "$OWNERSHIP_DIR" ] && continue
    [ "$path" = "$target" ] && continue
    existing="$prefix$(basename "$path")"
    [ "$(resource_name "$existing")" != "$wanted" ] \
      || fatal "name '$name' would share runtime resources with unowned path '$path'"
  done
}

assert_no_branch_collision() {
  local name=$1 wanted=$2 glob=$3 strip=$4 prefix=$5 existing

  while IFS= read -r existing; do
    existing="$prefix${existing#"$strip"}"
    valid_name "$existing" || continue
    [ "$existing" = "$name" ] && continue
    [ "$(resource_name "$existing")" != "$wanted" ] \
      || fatal "name '$name' would share runtime resources with branch '$(branch_name "$existing")'"
  done < <(git -C "$MAIN_ROOT" for-each-ref --format='%(refname:short)' "$glob")
}

assert_no_resource_collision() {
  local name=$1 wanted target existing file

  wanted=$(resource_name "$name")
  target=$(worktree_path "$name")

  assert_no_path_collision "$name" "$wanted" "$target" "$WORKTREE_PARENT" ""
  assert_no_path_collision "$name" "$wanted" "$target" "$ADOPT_PARENT" "$ADOPT_PREFIX"

  for file in "$OWNERSHIP_DIR"/*.json; do
    [ -e "$file" ] || [ -L "$file" ] || continue
    existing=$(basename "$file" .json)
    [ "$existing" = "$name" ] && continue
    [ "$(resource_name "$existing")" != "$wanted" ] \
      || fatal "name '$name' would share runtime resources with managed worktree '$existing'"
  done

  assert_no_branch_collision "$name" "$wanted" 'refs/heads/claude/*' claude/ "$ADOPT_PREFIX"
  assert_no_branch_collision "$name" "$wanted" 'refs/heads/worktree-*' worktree- ""
}

rewrite_local_ports() {
  local file=$1 offset=$2 temp

  temp="${file}.worktree.$$"

  [ -f "$file" ] || return 0
  localize_ports "$offset" < "$file" > "$temp" && mv "$temp" "$file"
}

compose_project_resources() {
  local project=$1
  local label="com.docker.compose.project=$project"

  docker ps -aq --filter "label=$label" || return 1
  docker network ls -q --filter "label=$label" || return 1
  docker volume ls -q --filter "label=$label" || return 1
}

compose_down() {
  local name=$1 project=$2 compose_file="$MAIN_ROOT/docker-compose.yml"

  valid_name "$name" || return 1
  ! is_main_resource "$name" || return 1
  [ "$project" = "huglead-$(resource_name "$name")" ] || return 1
  command -v docker >/dev/null 2>&1 || return 1
  [ -f "$compose_file" ] || return 1

  HUGLEAD_DEV_IMAGE=huglead-dev:cleanup \
  HUGLEAD_UID=$(id -u) \
  HUGLEAD_GID=$(id -g) \
  HUGLEAD_CHECKOUT_ROOT="$MAIN_ROOT" \
  HUGLEAD_MAIN_ROOT="$MAIN_ROOT" \
  HUGLEAD_AWS_DIR=/tmp \
    docker compose -p "$project" -f "$compose_file" down --remove-orphans \
      >/dev/null 2>&1
}

cleanup_resources() {
  local name=$1 project=$2 compose_owned=$3 failed=0

  valid_name "$name" || return 1
  [ "$project" = "huglead-$(resource_name "$name")" ] || return 1

  if [ "$compose_owned" = "true" ] && is_main_resource "$name"; then
    warn "kept compose project $project: it belongs to the main checkout"
  elif [ "$compose_owned" = "true" ]; then
    if compose_down "$name" "$project"; then
      log "removed compose project $project"
    else
      warn "could not remove compose project $project"
      failed=1
    fi
  fi

  return "$failed"
}

hash_start_offset() {
  local value=$1 hex

  if command -v sha256sum >/dev/null 2>&1; then
    hex=$(printf '%s' "$value" | sha256sum | cut -d' ' -f1 | cut -c1-4)
  else
    hex=$(printf '%s' "$value" | shasum -a 256 | cut -d' ' -f1 | cut -c1-4)
  fi

  printf '%s\n' $((PORT_OFFSET_MIN + 16#$hex % PORT_OFFSET_SPAN))
}

listening_ports() {
  if command -v ss >/dev/null 2>&1; then
    ss -H -ltn 2>/dev/null \
      | awk '{ endpoint = $4; sub(/^.*:/, "", endpoint); print endpoint }' || true
  elif command -v lsof >/dev/null 2>&1; then
    lsof -nP -iTCP -sTCP:LISTEN -Fn 2>/dev/null \
      | awk '/^n/ { sub(/^.*:/, ""); print }' || true
  fi
}

published_ports() {
  local ports

  ports=$(docker ps --format '{{.Ports}}' 2>/dev/null) || return 0
  grep -oE '[0-9]+->' <<<"$ports" | sed 's/->$//' || true
}

claimed_port_offsets() {
  local file offset

  for file in "$OWNERSHIP_DIR"/*.json; do
    [ -e "$file" ] || [ -L "$file" ] || continue
    offset=$(jq -r '.port_offset | numbers' "$file" 2>/dev/null) || continue

    if [ -n "$offset" ]; then
      printf '%s=%s\n' "$offset" "$(basename "$file" .json)"
    fi
  done

  while IFS= read -r file; do
    is_external_checkout "$file" "$MAIN_ROOT" || continue
    offset=$(external_port_offset "$file") || continue
    printf '%s=%s\n' "$offset" "$(checkout_key_from "$file" "$MAIN_ROOT")"
  done < <(git -C "$MAIN_ROOT" worktree list --porcelain | sed -n 's/^worktree //p')
}

port_set_busy_reason() {
  local candidate=$1 claimed=$2 listening=$3 published=$4 owner base port

  case "$claimed" in
    *" $candidate="*)
      owner=${claimed#*" $candidate="}
      printf "claimed by worktree record '%s'\n" "${owner%% *}"
      return 0
      ;;
  esac

  for base in "${PORT_BASES[@]}"; do
    port=$((base + candidate))

    case "$listening" in
      *" $port "*) printf 'port %s listening\n' "$port"; return 0 ;;
    esac

    case "$published" in
      *" $port "*) printf 'port %s published by a Docker container\n' "$port"; return 0 ;;
    esac
  done

  return 1
}

allocate_port_offset() {
  local target=$1 start step candidate reason first_reason='' claimed listening published

  start=$(hash_start_offset "$target") \
    || { log "could not hash '$target' into a port offset"; return 1; }
  claimed=" $(claimed_port_offsets | tr '\n' ' ') "
  listening=" $(listening_ports | tr '\n' ' ') "
  published=" $(published_ports | tr '\n' ' ') "

  for ((step = 0; step < PORT_OFFSET_SPAN; step++)); do
    candidate=$((PORT_OFFSET_MIN + (start - PORT_OFFSET_MIN + step) % PORT_OFFSET_SPAN))

    if reason=$(port_set_busy_reason "$candidate" "$claimed" "$listening" "$published"); then
      [ -n "$first_reason" ] || first_reason=$reason
      continue
    fi

    [ "$candidate" = "$start" ] \
      || log "hashed offset $start busy ($first_reason), using $candidate"
    printf '%s\n' "$candidate"
    return 0
  done

  log "no free port offset in $PORT_OFFSET_MIN-$((PORT_OFFSET_MIN + PORT_OFFSET_SPAN - 1)): every offset's ports are claimed by a worktree record, listening, or published by a Docker container (hashed offset $start: $first_reason)"
  return 1
}

CREATE_ACTIVE=0
CREATE_COMPLETE=0
TARGET_CREATION_STARTED=0
BRANCH_CREATED=0
COMPOSE_CREATED=0
CREATE_NAME=
CREATE_PATH=
CREATE_BRANCH=
CREATE_RESOURCE=
CREATE_COMPOSE_PROJECT=
CREATE_PORT_OFFSET=
CREATE_WEB_PORT=
CREATE_API_PORT=

rollback_create() {
  local cleanup_failed=0 registered='' record_file branch_oid=''

  set +e
  log "provisioning failed; rolling back only resources created by this invocation"
  record_file=$(ownership_file "$CREATE_NAME")
  [ -f "$record_file" ] && set_record_status "$record_file" failed

  if [ "$TARGET_CREATION_STARTED" = "1" ] && target_is_safe "$CREATE_NAME"; then
    registered=$(registered_path_for_branch "$CREATE_BRANCH")

    if [ "$registered" = "$CREATE_PATH" ]; then
      git -C "$MAIN_ROOT" worktree remove --force "$CREATE_PATH" >/dev/null 2>&1 \
        || { warn "worktree rollback was incomplete at $CREATE_PATH"; cleanup_failed=1; }
    elif [ -e "$CREATE_PATH" ] && load_ownership_record "$CREATE_NAME"; then
      find "$CREATE_PATH" -xdev -depth -delete >/dev/null 2>&1 \
        || { warn "partial target rollback was incomplete at $CREATE_PATH"; cleanup_failed=1; }
    fi
  fi

  if [ "$BRANCH_CREATED" = "1" ] && [ "$cleanup_failed" = "0" ] \
     && git -C "$MAIN_ROOT" show-ref --verify --quiet "refs/heads/$CREATE_BRANCH"; then
    branch_oid=$(git -C "$MAIN_ROOT" rev-parse "$CREATE_BRANCH" 2>/dev/null)

    if [ -n "$branch_oid" ] && [ -z "$(registered_path_for_branch "$CREATE_BRANCH")" ]; then
      set_record_collection "$record_file" failed delete-pending "$branch_oid" \
        || cleanup_failed=1

      if [ "$cleanup_failed" = "0" ] \
         && git -C "$MAIN_ROOT" branch -D "$CREATE_BRANCH" >/dev/null 2>&1; then
        set_record_collection "$record_file" failed deleted "$branch_oid" \
          || cleanup_failed=1
      else
        warn "branch rollback was incomplete for $CREATE_BRANCH"
        cleanup_failed=1
      fi
    else
      warn "branch rollback was incomplete for $CREATE_BRANCH"
      cleanup_failed=1
    fi
  elif [ "$BRANCH_CREATED" = "1" ]; then
    cleanup_failed=1
  fi

  if [ "$cleanup_failed" = "0" ] && [ "$COMPOSE_CREATED" = "1" ]; then
    compose_down "$CREATE_NAME" "$CREATE_COMPOSE_PROJECT" \
      || { warn "compose rollback was incomplete"; cleanup_failed=1; }
  fi

  if [ "$cleanup_failed" = "0" ] \
     && [ ! -e "$CREATE_PATH" ] && [ ! -L "$CREATE_PATH" ] \
     && ! git -C "$MAIN_ROOT" show-ref --verify --quiet "refs/heads/$CREATE_BRANCH"; then
    rm -f "$(ownership_file "$CREATE_NAME")"
  else
    warn "preserving the failed ownership record for a safe cleanup retry"
  fi
}

on_create_exit() {
  local status=$?

  if [ "$CREATE_ACTIVE" = "1" ] && [ "$CREATE_COMPLETE" != "1" ]; then
    rollback_create
  fi

  release_lock
  return "$status"
}

adopt_external_worktree() {
  local target=$1 offset rel
  local PORT_OFFSET_MIN=$EXTERNAL_PORT_OFFSET_MIN PORT_OFFSET_SPAN=$EXTERNAL_PORT_OFFSET_SPAN

  [ "$(git -C "$target" rev-parse --show-toplevel 2>/dev/null)" = "$target" ] \
    && [ "$(git -C "$target" rev-parse --path-format=absolute --git-common-dir)" = "$GIT_COMMON_DIR" ] \
    || fatal "'$target' is not a worktree of this repository"

  for rel in "${ENV_FILES[@]}"; do
    [ -f "$target/$rel" ] || [ -f "$MAIN_ROOT/$rel" ] \
      || fatal "required local file is missing: $MAIN_ROOT/$rel"
  done

  if ! offset=$(port_offset "$target"); then
    offset=$(allocate_port_offset "$target") || fatal "no free port offset for '$target'"
    printf 'PORT_OFFSET=%s\n' "$offset" > "$target/$EXTERNAL_PORT_FILE"
  fi
  log "isolated web $((DEV_PORT_BASE + offset)), api $((DEV_PORT_BASE + 1000 + offset)), state Worker $((DEV_PORT_BASE + 2000 + offset))"

  for rel in "${ENV_FILES[@]}"; do
    [ -f "$target/$rel" ] || cp "$MAIN_ROOT/$rel" "$target/$rel"
    (umask 077 && rewrite_local_ports "$target/$rel" "$offset")
  done

  log "starting the worktree dev container"
  (cd "$target" && ./dx.sh true) >&2
  (cd "$target" && bash scripts/setup-checkout.sh new) >&2 || fatal "setting up $target failed"
  log "worktree at $target is ready"
  printf '%s\n' "$target"
}

adopt_worktree() {
  local target=${1:-$PWD} parent base slug resolved registered_branch expected_branch

  [ "$#" -le 1 ] || { usage >&2; exit 2; }

  resolved=$(CDPATH='' cd -P -- "$target" 2>/dev/null && pwd -P) \
    || fatal "adopt target '$target' does not exist"

  if is_external_checkout "$resolved" "$MAIN_ROOT"; then
    adopt_external_worktree "$resolved"
    return
  fi

  case "$resolved" in
    "$ADOPT_PARENT"/*) parent=$ADOPT_PARENT ;;
    "$WORKTREE_PARENT"/*) parent=$WORKTREE_PARENT ;;
    *) fatal "adopt target '$resolved' is not beneath '$ADOPT_PARENT' or '$WORKTREE_PARENT'" ;;
  esac

  base=${resolved#"$parent"/}

  case "$base" in
    */*) fatal "adopt target '$resolved' is not directly beneath '$parent'" ;;
  esac

  [[ "$base" =~ ^[A-Za-z0-9][A-Za-z0-9-]*$ ]] \
    || fatal "worktree directory '$base' cannot be adopted; it must match [A-Za-z0-9][A-Za-z0-9-]*"

  if [ "$parent" = "$ADOPT_PARENT" ]; then
    slug="$ADOPT_PREFIX$base"
  else
    ! slug_is_adopted "$base" \
      || fatal "names beginning with '$ADOPT_PREFIX' are reserved for adopted worktrees"
    slug=$base
  fi
  expected_branch=$(branch_name "$slug")
  registered_branch=$(registered_branch_for_path "$resolved")

  [ -n "$registered_branch" ] \
    || fatal "'$resolved' is not a registered worktree of this repository"
  [ "$registered_branch" = "$expected_branch" ] \
    || fatal "'$resolved' is on branch '$registered_branch'; adoption expects '$expected_branch'"

  provision_worktree "$slug" adopt
}

create_worktree() {
  [ "$#" -eq 1 ] || { usage >&2; exit 2; }
  provision_worktree "$1" create
}

provision_worktree() {
  local name=$1 mode=${2:-create} target branch base_commit registered target_branch
  local rel offset web_port api_port state_worker_port resource project
  local compose_existing setup resume=0

  exec 3>&1
  exec 1>&2
  validate_name "$name"
  ! is_main_resource "$name" \
    || fatal "name '$name' is reserved for the main checkout"

  [ "$mode" = adopt ] || ! slug_is_adopted "$name" \
    || fatal "names beginning with '$ADOPT_PREFIX' are reserved for adopted worktrees"

  command -v docker >/dev/null 2>&1 || fatal "docker not on PATH"

  git -C "$MAIN_ROOT" show-ref --verify --quiet "refs/heads/$BASE_BRANCH" \
    || fatal "base branch '$BASE_BRANCH' does not exist"

  for rel in "${ENV_FILES[@]}"; do
    [ -f "$MAIN_ROOT/$rel" ] || fatal "required local file is missing: $rel"
  done

  acquire_lock
  assert_all_records_valid
  target=$(worktree_path "$name")
  branch=$(branch_name "$name")
  assert_target_safe "$name"

  if load_ownership_record "$name"; then
    registered=$(registered_path_for_branch "$REC_BRANCH")
    target_branch=$(registered_branch_for_path "$REC_PATH")

    if [ "$REC_STATUS" = "ready" ] \
       && [ "$registered" = "$REC_PATH" ] \
       && [ "$target_branch" = "$REC_BRANCH" ]; then
      release_lock
      trap - EXIT
      log "reusing managed worktree '$name' at $REC_PATH"
      log "open it with: cd '$REC_PATH' && claude"
      printf '%s\n' "$REC_PATH" >&3
      exec 3>&-
      return
    fi

    if [ "$mode" = adopt ] \
       && [ "$REC_STATUS" = "failed" ] \
       && [ "$REC_BRANCH_STATE" = "present" ] \
       && [ "$registered" = "$REC_PATH" ] \
       && [ "$target_branch" = "$REC_BRANCH" ]; then
      resume=1
      log "resuming the failed provisioning of '$name' at $REC_PATH"
    else
      fatal "managed worktree '$name' is incomplete (status: $REC_STATUS); remove it before recreating"
    fi
  else
    [ "$?" = "1" ] || fatal "ownership record for '$name' is malformed"
  fi

  assert_no_resource_collision "$name"
  registered=$(registered_path_for_branch "$branch")
  target_branch=$(registered_branch_for_path "$target")

  if [ "$mode" = adopt ]; then
    [ "$registered" = "$target" ] \
      || fatal "branch '$branch' is not the registered worktree at '$target'"
    [ "$target_branch" = "$branch" ] \
      || fatal "target '$target' is registered to branch '$target_branch', not '$branch'"
    [ -d "$target" ] && [ ! -L "$target" ] \
      || fatal "adopt target '$target' is not a physical directory"
    git -C "$MAIN_ROOT" show-ref --verify --quiet "refs/heads/$branch" \
      || fatal "branch '$branch' does not exist; nothing to adopt"
  else
    [ -z "$registered" ] \
      || fatal "unowned branch '$branch' is already registered at '$registered'"
    [ -z "$target_branch" ] \
      || fatal "unowned target '$target' is registered to branch '$target_branch'"
    [ ! -e "$target" ] && [ ! -L "$target" ] \
      || fatal "unowned target '$target' already exists"

    ! git -C "$MAIN_ROOT" show-ref --verify --quiet "refs/heads/$branch" \
      || fatal "unowned branch '$branch' already exists; refusing adoption"
  fi

  resource=$(resource_name "$name")
  project="huglead-$resource"

  if [ "$resume" = "1" ]; then
    offset=$REC_PORT_OFFSET
  else
    compose_existing=$(compose_project_resources "$project") \
      || fatal "could not inspect Docker resources for '$project'"

    [ -z "$compose_existing" ] \
      || fatal "unowned Compose resources already exist for '$project'; refusing adoption"

    offset=$(allocate_port_offset "$target") || fatal "no free port offset for '$target'"
  fi

  web_port=$((DEV_PORT_BASE + offset))
  api_port=$((DEV_PORT_BASE + 1000 + offset))
  state_worker_port=$((DEV_PORT_BASE + 2000 + offset))

  CREATE_ACTIVE=1
  CREATE_NAME=$name
  CREATE_PATH=$target
  CREATE_BRANCH=$branch
  CREATE_RESOURCE=$resource
  CREATE_COMPOSE_PROJECT=$project
  CREATE_PORT_OFFSET=$offset
  CREATE_WEB_PORT=$web_port
  CREATE_API_PORT=$api_port
  trap on_create_exit EXIT
  write_create_record creating

  if [ "$resume" = "1" ] && [ "$REC_COMPOSE_OWNED" = "true" ]; then
    COMPOSE_CREATED=1
    set_record_compose_owned "$(ownership_file "$name")"
  fi

  release_lock

  exclude_asset_branches

  if [ "$mode" = adopt ]; then
    log "adopting existing worktree '$branch' at $target"
  else
    base_commit=$(fetch_base_commit) \
      || fatal "could not fetch origin/$BASE_BRANCH and it was never fetched before"
    log "creating '$branch' from origin/$BASE_BRANCH at ${base_commit:0:7}"
    git -C "$MAIN_ROOT" branch "$branch" "$base_commit"
    BRANCH_CREATED=1
    TARGET_CREATION_STARTED=1
    git -C "$MAIN_ROOT" worktree add "$target" "$branch"
  fi

  assert_target_safe "$name"

  for rel in "${ENV_FILES[@]}"; do
    mkdir -p "$target/$(dirname "$rel")"
    cp "$MAIN_ROOT/$rel" "$target/$rel"
  done

  bash "$(dirname -- "${BASH_SOURCE[0]}")/sync-env.sh" "$target" "$offset" </dev/null \
    || warn "scripts/sync-env.sh failed for $target; its next ./dx.sh run retries it"

  rewrite_local_ports "$target/apps/api/.env" "$offset"
  rewrite_local_ports "$target/apps/web/.env" "$offset"
  log "isolated web $web_port, api $api_port, state Worker $state_worker_port"

  [ -x "$target/dx.sh" ] || fatal "dx.sh is not executable in the new worktree"
  COMPOSE_CREATED=1
  set_record_compose_owned "$(ownership_file "$name")"
  log "starting the worktree dev container"
  (cd "$target" && ./dx.sh true)

  setup="$target/scripts/setup-checkout.sh"
  if [ ! -f "$setup" ]; then
    setup="$(CDPATH='' cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)/setup-checkout.sh"
    warn "$target predates scripts/setup-checkout.sh; setting it up with $setup instead"
  fi
  log "setting up $target with $setup"
  (cd "$target" && bash "$setup" new) || fatal "setting up $target failed"

  set_record_status "$(ownership_file "$name")" ready
  CREATE_COMPLETE=1
  trap - EXIT
  log "worktree '$name' is ready"
  log "open it with: cd '$target' && claude"
  printf '%s\n' "$target" >&3
  exec 3>&-
}

remove_worktree() {
  local name=${1:-} force=0 target branch registered target_branch dirty ahead result
  local branch_oid

  [ -n "$name" ] || { usage >&2; exit 2; }
  validate_name "$name"
  shift

  if [ "${1:-}" = "--force" ]; then
    force=1
    shift
  fi

  [ "$#" -eq 0 ] || { usage >&2; exit 2; }

  assert_layout_physical
  [ -d "$OWNERSHIP_DIR" ] \
    || fatal "'$name' has no new-layout ownership record; refusing removal"
  acquire_lock
  if load_ownership_record "$name"; then
    :
  else
    result=$?
    [ "$result" = "1" ] \
      && fatal "'$name' has no new-layout ownership record; refusing removal"
    fatal "ownership record for '$name' is malformed; refusing removal"
  fi

  if [ "$REC_STATUS" = "creating" ] && [ "$force" != "1" ]; then
    fatal "managed worktree '$name' is still being created; retry later or pass --force for a stale record"
  fi

  target=$REC_PATH
  branch=$REC_BRANCH
  assert_target_safe "$name"
  registered=$(registered_path_for_branch "$branch")
  target_branch=$(registered_branch_for_path "$target")

  if [ "$REC_BRANCH_STATE" = "deleted" ]; then
    [ -z "$registered" ] \
      || fatal "a new '$branch' is live at '$registered'; refusing to mistake it for the collected branch"
    ! git -C "$MAIN_ROOT" show-ref --verify --quiet "refs/heads/$branch" \
      || fatal "a new '$branch' exists; refusing to mistake it for the collected branch"
    [ ! -e "$target" ] && [ ! -L "$target" ] \
      || fatal "collected target '$target' reappeared; refusing resource cleanup"
  elif [ "$REC_BRANCH_STATE" = "delete-pending" ]; then
    if git -C "$MAIN_ROOT" show-ref --verify --quiet "refs/heads/$branch"; then
      fatal "branch deletion for '$branch' has an unresolved prior outcome; no cleanup was attempted"
    fi

    [ -z "$registered" ] && [ ! -e "$target" ] && [ ! -L "$target" ] \
      || fatal "pending branch '$branch' has a live or existing target; no cleanup was attempted"
    set_record_collection "$REC_FILE" removing deleted "$REC_COLLECTION_BRANCH_OID"
    load_ownership_record "$name" \
      || fatal "ownership record changed while resuming removal"
  fi

  if [ "$REC_BRANCH_STATE" != "present" ]; then
    if ! cleanup_resources "$REC_NAME" "$REC_COMPOSE_PROJECT" "$REC_COMPOSE_OWNED"; then
      set_record_status "$REC_FILE" failed
      fatal "runtime cleanup was incomplete; the exact ownership record was retained"
    fi

    rm -f "$REC_FILE"
    release_lock
    trap - EXIT
    return
  fi

  [ -z "$registered" ] || [ "$registered" = "$target" ] \
    || fatal "owned branch '$branch' is registered at another worktree; refusing removal"
  [ -z "$target_branch" ] || [ "$target_branch" = "$branch" ] \
    || fatal "owned target '$target' belongs to '$target_branch'; refusing removal"

  if [ -e "$target" ] && [ "$registered" != "$target" ]; then
    fatal "owned target '$target' exists but is not its registered worktree; refusing path cleanup"
  fi

  if git -C "$MAIN_ROOT" show-ref --verify --quiet "refs/heads/$branch"; then
    git -C "$MAIN_ROOT" show-ref --verify --quiet "refs/heads/$BASE_BRANCH" \
      || fatal "base branch '$BASE_BRANCH' does not exist"
    ahead=$(commits_ahead "$branch")

    if [ "$force" != "1" ] && [ "$ahead" != "0" ]; then
      fatal "'$branch' has $ahead commit(s) on neither $BASE_BRANCH nor origin/$BASE_BRANCH; merge it or pass --force"
    fi
  fi

  if [ "$registered" = "$target" ]; then
    dirty=$(git -C "$target" status --porcelain --untracked-files=normal)

    if [ "$force" != "1" ] && [ -n "$dirty" ]; then
      fatal "worktree '$name' is dirty; commit/stash changes or pass --force"
    fi
  fi

  set_record_status "$REC_FILE" removing

  if [ "$registered" = "$target" ]; then
    assert_target_safe "$name"

    if [ "$force" = "1" ]; then
      git -C "$MAIN_ROOT" worktree remove --force "$target"
    else
      git -C "$MAIN_ROOT" worktree remove "$target"
    fi

    log "removed worktree $target"
  fi

  load_ownership_record "$name" \
    || fatal "ownership record changed before branch deletion"
  [ "$REC_STATUS" = "removing" ] && [ "$REC_BRANCH_STATE" = "present" ] \
    || fatal "ownership lifecycle changed before branch deletion"
  [ -z "$(registered_path_for_branch "$branch")" ] \
    || fatal "branch '$branch' became live; no runtime cleanup was attempted"
  [ ! -e "$target" ] && [ ! -L "$target" ] \
    || fatal "target '$target' still exists; no runtime cleanup was attempted"

  git -C "$MAIN_ROOT" show-ref --verify --quiet "refs/heads/$branch" \
    || fatal "owned branch '$branch' disappeared before Git could gate cleanup"
  branch_oid=$(git -C "$MAIN_ROOT" rev-parse "$branch")

  if [ "$force" != "1" ]; then
    ahead=$(commits_ahead "$branch")
    [ "$ahead" = "0" ] \
      || fatal "'$branch' changed and is now $ahead commit(s) ahead; no runtime cleanup was attempted"
  fi

  set_record_collection "$REC_FILE" removing delete-pending "$branch_oid"
  load_ownership_record "$name" \
    || fatal "ownership record changed while arming branch deletion"

  [ "$REC_BRANCH_STATE" = "delete-pending" ] \
    && [ "$REC_COLLECTION_BRANCH_OID" = "$branch_oid" ] \
    || fatal "branch deletion claim failed validation"
  [ -z "$(registered_path_for_branch "$branch")" ] \
    || { set_record_status "$REC_FILE" failed; fatal "branch '$branch' became live; no runtime cleanup was attempted"; }
  [ "$(git -C "$MAIN_ROOT" rev-parse "$branch" 2>/dev/null)" = "$branch_oid" ] \
    || { set_record_status "$REC_FILE" failed; fatal "branch '$branch' changed; no runtime cleanup was attempted"; }

  if ! git -C "$MAIN_ROOT" branch -D "$branch" >/dev/null; then
    set_record_status "$REC_FILE" failed
    fatal "Git refused to delete '$branch'; no runtime cleanup was attempted"
  fi

  set_record_collection "$REC_FILE" removing deleted "$branch_oid"
  log "deleted branch '$branch'"

  if git -C "$MAIN_ROOT" show-ref --verify --quiet "refs/heads/$branch" \
     || [ -n "$(registered_path_for_branch "$branch")" ]; then
    set_record_status "$REC_FILE" failed
    fatal "a new '$branch' appeared after collection; no runtime cleanup was attempted"
  fi

  if ! cleanup_resources "$REC_NAME" "$REC_COMPOSE_PROJECT" "$REC_COMPOSE_OWNED"; then
    set_record_status "$REC_FILE" failed
    fatal "runtime cleanup was incomplete; the collected branch record was retained"
  fi

  rm -f "$REC_FILE"
  release_lock
  trap - EXIT
}

list_worktrees() {
  local file name registered

  assert_layout_physical
  printf 'NAME\tPATH\tBRANCH\n'
  [ -d "$OWNERSHIP_DIR" ] || return 0

  for file in "$OWNERSHIP_DIR"/*.json; do
    [ -e "$file" ] || [ -L "$file" ] || continue
    name=$(basename "$file" .json)

    if ! load_ownership_record "$name"; then
      warn "skipping malformed ownership record '$file'"
      continue
    fi

    registered=$(registered_path_for_branch "$REC_BRANCH")
    [ "$registered" = "$REC_PATH" ] || continue
    printf '%s\t%s\t%s\n' "$REC_NAME" "$REC_PATH" "$REC_BRANCH"
  done
}

gc_worktrees() {
  local file branch name target ahead collected=0 result branch_oid registered

  assert_layout_physical
  [ -d "$OWNERSHIP_DIR" ] || return 0
  acquire_lock
  git -C "$MAIN_ROOT" show-ref --verify --quiet "refs/heads/$BASE_BRANCH" || return 0

  for file in "$OWNERSHIP_DIR"/*.json; do
    [ -e "$file" ] || [ -L "$file" ] || continue
    name=$(basename "$file" .json)

    if load_ownership_record "$name"; then
      :
    else
      result=$?

      if [ "$result" = "1" ]; then
        continue
      fi

      warn "ignoring '$file': ownership record is malformed"
      continue
    fi

    case "$REC_STATUS" in creating | removing) continue ;; esac
    branch=$REC_BRANCH
    target=$REC_PATH
    target_is_safe "$name" \
      || { warn "ignoring '$branch': owned target is not physically safe"; continue; }

    if [ -e "$target" ]; then
      warn "keeping '$branch': unregistered target still exists at $target"
      continue
    fi

    registered=$(registered_path_for_branch "$branch")

    if [ "$REC_BRANCH_STATE" = "deleted" ]; then
      if [ -n "$registered" ] \
         || git -C "$MAIN_ROOT" show-ref --verify --quiet "refs/heads/$branch"; then
        warn "keeping resources: a new '$branch' exists after the owned branch was collected"
        continue
      fi
    elif [ "$REC_BRANCH_STATE" = "delete-pending" ]; then
      if [ -n "$registered" ] \
         || git -C "$MAIN_ROOT" show-ref --verify --quiet "refs/heads/$branch"; then
        set_record_status "$REC_FILE" failed
        warn "keeping '$branch': a prior deletion has an unresolved outcome"
        continue
      fi

      set_record_collection "$REC_FILE" collecting deleted "$REC_COLLECTION_BRANCH_OID"
      load_ownership_record "$name" \
        || { warn "keeping '$branch': collection record could not be revalidated"; continue; }
    else
      [ -z "$registered" ] || continue
      git -C "$MAIN_ROOT" show-ref --verify --quiet "refs/heads/$branch" || continue

      ahead=$(commits_ahead "$branch" 2>/dev/null) \
        || continue

      if [ "$ahead" != "0" ]; then
        log "keeping '$branch': $ahead commit(s) on neither $BASE_BRANCH nor origin/$BASE_BRANCH"
        continue
      fi

      branch_oid=$(git -C "$MAIN_ROOT" rev-parse "$branch" 2>/dev/null) || continue
      set_record_collection "$REC_FILE" collecting delete-pending "$branch_oid"

      if ! load_ownership_record "$name" \
         || [ "$REC_STATUS" != "collecting" ] \
         || [ "$REC_BRANCH_STATE" != "delete-pending" ] \
         || [ "$REC_COLLECTION_BRANCH_OID" != "$branch_oid" ]; then
        warn "keeping '$branch': collection record changed before deletion"
        continue
      fi

      [ -z "$(registered_path_for_branch "$branch")" ] \
        || { set_record_status "$REC_FILE" failed; warn "keeping '$branch': it became live before deletion"; continue; }
      [ ! -e "$target" ] && [ ! -L "$target" ] \
        || { set_record_status "$REC_FILE" failed; warn "keeping '$branch': its target reappeared"; continue; }
      [ "$(git -C "$MAIN_ROOT" rev-parse "$branch" 2>/dev/null)" = "$branch_oid" ] \
        || { set_record_status "$REC_FILE" failed; warn "keeping '$branch': it changed before deletion"; continue; }
      ahead=$(commits_ahead "$branch" 2>/dev/null) \
        || { set_record_status "$REC_FILE" failed; continue; }
      [ "$ahead" = "0" ] \
        || { set_record_status "$REC_FILE" failed; warn "keeping '$branch': it became ahead before deletion"; continue; }

      log "collecting owned orphan '$branch'"

      if ! git -C "$MAIN_ROOT" branch -D "$branch" >/dev/null; then
        set_record_status "$REC_FILE" failed
        warn "keeping '$branch': Git refused deletion; no runtime cleanup was attempted"
        continue
      fi

      set_record_collection "$REC_FILE" collecting deleted "$branch_oid"
    fi

    if git -C "$MAIN_ROOT" show-ref --verify --quiet "refs/heads/$branch" \
       || [ -n "$(registered_path_for_branch "$branch")" ]; then
      set_record_status "$REC_FILE" failed
      warn "keeping resources: a new '$branch' appeared after collection"
      continue
    fi

    if ! cleanup_resources "$REC_NAME" "$REC_COMPOSE_PROJECT" "$REC_COMPOSE_OWNED"; then
      set_record_status "$REC_FILE" failed
      warn "keeping collection record for '$branch': runtime cleanup was incomplete"
      continue
    fi

    rm -f "$REC_FILE"
    collected=$((collected + 1))
  done

  [ "$collected" -eq 0 ] || log "garbage-collected $collected orphaned worktree(s)"
  release_lock
  trap - EXIT
}

case "$COMMAND" in
  create) create_worktree "$@" ;;
  adopt) adopt_worktree "$@" ;;
  remove) remove_worktree "$@" ;;
  list) [ "$#" -eq 0 ] || { usage >&2; exit 2; }; list_worktrees ;;
  gc) [ "$#" -eq 0 ] || { usage >&2; exit 2; }; gc_worktrees ;;
esac
