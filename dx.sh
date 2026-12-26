#!/usr/bin/env bash

set -euo pipefail

log() { printf '[dx] %s\n' "$*" >&2; }
fatal() { log "FATAL: $*"; exit 1; }

if [ "${DX_NATIVE:-0}" != 1 ]; then
  command -v docker >/dev/null 2>&1 \
    || fatal "docker not on PATH — install Docker (Docker Desktop >= 4.34 on macOS, with host networking enabled) and retry, or set DX_NATIVE=1 to run natively"
fi
command -v git >/dev/null 2>&1 || fatal "git not on PATH"
[ "$#" -ge 1 ] || fatal "usage: ./dx.sh <command...>"

INVOKE_DIR=$(pwd -P)
CHECKOUT_ROOT=$(git -C "$INVOKE_DIR" rev-parse --show-toplevel 2>/dev/null) \
  || fatal "not inside a git checkout"
CHECKOUT_ROOT=$(CDPATH='' cd -P -- "$CHECKOUT_ROOT" && pwd -P)
GIT_COMMON_DIR=$(git -C "$INVOKE_DIR" rev-parse --path-format=absolute --git-common-dir)
MAIN_ROOT=$(CDPATH='' cd -P -- "$(dirname "$GIT_COMMON_DIR")" && pwd -P)

case "$INVOKE_DIR/" in
  "$MAIN_ROOT"/* | "$CHECKOUT_ROOT"/*) ;;
  *) fatal "current directory $INVOKE_DIR is outside the repo mount $MAIN_ROOT" ;;
esac

# shellcheck source=scripts/port-offset.sh
. "$CHECKOUT_ROOT/scripts/port-offset.sh"

EXTERNAL=0
ADOPT_HINT=
if is_external_checkout "$CHECKOUT_ROOT" "$MAIN_ROOT"; then
  EXTERNAL=1
  ADOPT_HINT="; run ./scripts/worktree.sh adopt in it first"
fi

OFFSET=$(port_offset "$CHECKOUT_ROOT") \
  || fatal "could not compute port offset for $CHECKOUT_ROOT$ADOPT_HINT"
export WEB_PORT=$((DEV_PORT_BASE + OFFSET))
export API_PORT=$((WEB_PORT + 1000)) STATE_PORT=$((WEB_PORT + 2000))
bash "$CHECKOUT_ROOT/scripts/sync-env.sh" "$CHECKOUT_ROOT" "$OFFSET" </dev/null >&2 \
  || log "WARN: scripts/sync-env.sh failed; running the command anyway"
[ "${DX_NATIVE:-0}" != 1 ] || exec "$@"

CHECKOUT_KEY=$(checkout_key_from "$CHECKOUT_ROOT" "$MAIN_ROOT") \
  || fatal "could not derive a checkout identity for $CHECKOUT_ROOT"
CHECKOUT_NAME=$(printf '%s' "$CHECKOUT_KEY" | LC_ALL=C tr '[:upper:]' '[:lower:]' | tr -c 'a-z0-9' '_')

PROJECT="huglead-$CHECKOUT_NAME"
DEV_COMPOSE_FILE="$CHECKOUT_ROOT/docker-compose.yml"
[ -f "$DEV_COMPOSE_FILE" ] || fatal "$DEV_COMPOSE_FILE not found"

COMPOSE=(docker compose -p "$PROJECT" -f "$DEV_COMPOSE_FILE")

export HUGLEAD_MAIN_ROOT="$MAIN_ROOT"
if [ "$EXTERNAL" = 1 ]; then
  # Mount only the shared Git directory of the main checkout; the extra file mounts this checkout.
  export HUGLEAD_MAIN_ROOT="$GIT_COMMON_DIR"
  COMPOSE+=(-f "$CHECKOUT_ROOT/docker-compose.external.yml")
fi
export HUGLEAD_CHECKOUT_ROOT="$CHECKOUT_ROOT"
HUGLEAD_UID=$(id -u)
HUGLEAD_GID=$(id -g)
export HUGLEAD_UID HUGLEAD_GID
HUGLEAD_DEV_IMAGE="huglead-dev:$(sha256_hex < "$CHECKOUT_ROOT/Dockerfile.dev" | cut -c1-12)"
export HUGLEAD_DEV_IMAGE

HUGLEAD_AWS_DIR="$HOME/.aws"
EMPTY_MOUNT_DIR="$HOME/.cache/huglead/empty-mount"
[ -d "$HUGLEAD_AWS_DIR" ] || { mkdir -p "$EMPTY_MOUNT_DIR"; HUGLEAD_AWS_DIR="$EMPTY_MOUNT_DIR"; }
export HUGLEAD_AWS_DIR

DEV_RUNNING=0
TAB=$(printf '\t')

while IFS="$TAB" read -r ps_name ps_image; do
  case "$ps_name" in
    "$PROJECT-dev-1") if [ "$ps_image" = "$HUGLEAD_DEV_IMAGE" ]; then DEV_RUNNING=1; fi ;;
  esac
done < <(docker ps --format '{{.Names}}\t{{.Image}}' 2>/dev/null || true)

if [ "$DEV_RUNNING" != "1" ]; then
  for volume in huglead-bun-cache huglead-pw-browsers huglead-tf-plugin-cache; do
    docker volume inspect "$volume" >/dev/null 2>&1 || docker volume create "$volume" >/dev/null
  done

  if ! docker image inspect "$HUGLEAD_DEV_IMAGE" >/dev/null 2>&1; then
    log "building dev image $HUGLEAD_DEV_IMAGE (one-off for this Dockerfile.dev revision)"
    docker build -t "$HUGLEAD_DEV_IMAGE" - < "$CHECKOUT_ROOT/Dockerfile.dev" 1>&2 \
      || fatal "docker build of $HUGLEAD_DEV_IMAGE failed"
  fi

  "${COMPOSE[@]}" up -d 1>&2 \
    || fatal "could not start the dev container (compose project $PROJECT)"
fi

EXEC_ARGS=(--workdir "$INVOKE_DIR" -e WEB_PORT -e API_PORT -e STATE_PORT)

for var in AWS_PROFILE CI E2E GIT_INDEX_FILE GIT_PREFIX; do
  if [ -n "${!var+x}" ]; then
    EXEC_ARGS+=(-e "$var")
  fi
done

if [ -n "${DX_FORWARD:-}" ]; then
  IFS=', ' read -r -a FORWARD_VARS <<<"$DX_FORWARD"
  for var in "${FORWARD_VARS[@]}"; do
    case "$var" in
      "") continue ;;
      [0-9]* | *[!A-Za-z0-9_]*) fatal "DX_FORWARD entry \"$var\" is not an environment variable name" ;;
    esac
    [ -n "${!var+x}" ] || fatal "DX_FORWARD names $var but it is not exported in the calling shell"
    export "${var?}"
    EXEC_ARGS+=(-e "$var")
  done
fi

if [ -t 0 ] && [ -t 1 ]; then
  exec "${COMPOSE[@]}" exec "${EXEC_ARGS[@]}" dev "$@"
fi

export DX_EXEC_ID="$$.$RANDOM"
EXEC_ARGS+=(-T -e DX_EXEC_ID)

# shellcheck disable=SC2329 # the traps below call it
forward_signal() {
  docker exec "$PROJECT-dev-1" sh -c '
    ps -eo pid=,ppid= | while read -r pid ppid; do
      [ "$ppid" = 0 ] && grep -qzxF "DX_EXEC_ID=$2" "/proc/$pid/environ" 2>/dev/null \
        && kill -s "$1" -- "-$pid"
    done' sh "$1" "$DX_EXEC_ID" >/dev/null 2>&1 || true
}

trap 'forward_signal INT' INT
trap 'forward_signal TERM' TERM
trap 'forward_signal HUP' HUP

"${COMPOSE[@]}" exec "${EXEC_ARGS[@]}" dev "$@" <&0 &
client=$!

while :; do
  status=0
  wait "$client" || status=$?
  kill -0 "$client" 2>/dev/null || break
done

exit "$status"
