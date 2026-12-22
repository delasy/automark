#!/usr/bin/env bash
# shellcheck disable=SC2016 # jq programs
set -euo pipefail
. "$(dirname "$0")/factory-name.sh" || exit 2

usage() {
  cat >&2 <<'EOF'
usage: state.sh {name} init <feature|bug|followups|chore> [idea]  create run.json (keeps an existing one)
       state.sh {name} get [jq-filter]                         print a value (raw)
       state.sh {name} put <.key> <string>                     set a string
       state.sh {name} set <.key> <json>                       set a JSON value
       state.sh {name} phase <id> <ok|fail|skip> [note]        record a phase result; <id> is setup, plan, part-NN, strip,
                                                               sync, pr, release, ready, ci, infra, merge, deploy, smoke,
                                                               infra-post or cleanup
       state.sh {name} add followups <text>                    append a follow-up line
       state.sh {name} drop followups <text>                   remove a follow-up line
       state.sh {name} part <NN> <sha>                         record part NN's commit
       state.sh {name} summary                                 one-screen view, with the next phase to run
EOF
  exit 2
}

[ "$#" -ge 2 ] || usage
name=$1 cmd=$2
shift 2
require_name "$name"

root=$(git rev-parse --show-toplevel)
dir="$root/.factory/$name"
file="$dir/run.json"
now=$(date -u +%Y-%m-%dT%H:%M:%SZ)
tail_phases='strip sync pr release ready ci infra merge deploy smoke infra-post cleanup'

write() {
  local tmp
  tmp=$(mktemp "$dir/.run.XXXXXX")
  jq "$@" "$file" >"$tmp" && mv "$tmp" "$file"
}

need() { [ -f "$file" ] || { echo "state.sh: $file missing; run init first" >&2; exit 1; }; }

part_no() { [[ "$1" =~ ^(0[1-9]|[1-9][0-9])$ ]] || usage; }

phase_id() {
  [[ "$1" =~ ^(setup|plan|strip|sync|pr|release|ready|ci|infra|merge|deploy|smoke|infra-post|cleanup|part-(0[1-9]|[1-9][0-9]))$ ]] || usage
}

spec_parts() {
  local parts=""
  if [ -f "$root/docs/$name.md" ]; then
    parts=$(awk '/^## /{p = /^## Parts *$/; next} p' "$root/docs/$name.md" |
      sed -nE "s|^[0-9]+\\. +\`?docs/$name/([0-9]{2})-.*|\\1|p" | awk '!seen[$0]++' | paste -sd' ' -)
  fi
  echo "${parts:-01}"
}

case "$cmd" in
  init)
    [ "$#" -ge 1 ] || usage
    kind=$1 idea=${2:-}
    case "$kind" in feature | bug | followups | chore) ;; *) usage ;; esac
    mkdir -p "$dir/logs" "$dir/shots" "$dir/diffs"
    if [ ! -f "$file" ]; then
      common=$(git rev-parse --path-format=absolute --git-common-dir)
      jq -n --arg name "$name" --arg kind "$kind" --arg idea "$idea" --arg now "$now" \
        --arg branch "$(git branch --show-current)" --arg worktree "$root" \
        --arg main_root "$(dirname "$common")" \
        '{name: $name, kind: $kind, idea: $idea, stage: null, status: "running", created: $now,
          branch: $branch, worktree: $worktree, main_root: $main_root,
          phases: {}, parts: {}, followups: [], pr: null, version: null,
          merge_sha: null, deploy: null, stop_reason: null}' >"$file"
    fi
    echo "OK: $file"
    ;;
  get)
    need
    jq -r "${1:-.}" "$file"
    ;;
  put)
    [ "$#" -eq 2 ] || usage
    need
    write --arg v "$2" "$1 = \$v"
    ;;
  set)
    [ "$#" -eq 2 ] || usage
    need
    write --argjson v "$2" "$1 = \$v"
    ;;
  phase)
    [ "$#" -ge 2 ] || usage
    need
    phase_id "$1"
    case "$2" in ok | fail | skip) ;; *) usage ;; esac
    write --arg id "$1" --arg s "$2" --arg note "${3:-}" --arg now "$now" \
      '.phases[$id] = {status: $s, note: $note, at: $now}'
    ;;
  add | drop)
    [ "$#" -eq 2 ] && [ "$1" = followups ] || usage
    need
    if [ "$cmd" = add ]; then
      write --arg v "$2" '.followups += [$v] | .followups |= unique'
    else
      write --arg v "$2" '.followups -= [$v]'
    fi
    ;;
  part)
    [ "$#" -eq 2 ] || usage
    part_no "$1"
    need
    sha=$(git rev-parse --verify --quiet "$2^{commit}") || { echo "state.sh: '$2' is not a commit" >&2; exit 1; }
    write --arg n "$1" --arg sha "$sha" --arg now "$now" '.parts[$n] = {sha: $sha, at: $now}'
    ;;
  summary)
    need
    order="setup plan"
    for n in $(spec_parts); do order+=" part-$n"; done
    order+=" $tail_phases"
    jq -r --arg order "$order" '
      . as $run
      | ([$order | split(" ")[] | select(($run.phases[.].status // "") | IN("ok", "skip") | not)] | first // "done") as $next
      | "\(.name) [\(.kind)] status=\(.status) branch=\(.branch) stage=\(.stage // "-")",
        "pr=\(.pr.number // "-") version=\(.version // "-") merge=\(.merge_sha[0:7] // "-") deploy=\(.deploy.status // "-")",
        "phases: " + ([.phases | to_entries[] | "\(.key)=\(.value.status)"] | join(" ")),
        "next: \($next)  followups=\(.followups | length)" + (if .stop_reason then "  stop=\(.stop_reason)" else "" end)
    ' "$file"
    ;;
  *) usage ;;
esac
