#!/usr/bin/env bash
set -uo pipefail

usage() {
  echo "usage: ci-reuse.sh --repo <owner/name> --sha <commit> --event <event> --want-e2e <true|false> --want-unit <true|false>" >&2
  exit 2
}

decide() {
  printf 'reuse=%s\nreason=%s\n' "$1" "$2"
  exit 0
}

no_reuse() {
  decide false "$1"
}

deciding_run() {
  jq -c --arg head "$1" '
    if (.total_count // 0) > (.workflow_runs | length) then error("more runs than one page") else . end
    | [.workflow_runs[]
        | select(.head_sha == $head and .event == "pull_request" and .status == "completed")
        # matches the `[draft] ` run-name prefix set in ci.yml and e2e.yml
        | select((.display_title // "") | startswith("[draft] ") | not)]
    # prefer runs that actually ran (not skipped, then not cancelled), newest among those
    | max_by([(if .conclusion == "skipped" then 0 elif .conclusion == "cancelled" then 1 else 2 end), .id])
    | if . == null then {id: null, conclusion: "missing"} else {id, conclusion: (.conclusion // "missing")} end'
}

repo=
sha=
event=
want_e2e=
want_unit=
while [ "$#" -ge 2 ]; do
  case "$1" in
    --repo) repo=$2 ;;
    --sha) sha=$2 ;;
    --event) event=$2 ;;
    --want-e2e) want_e2e=$2 ;;
    --want-unit) want_unit=$2 ;;
    *) usage ;;
  esac
  shift 2
done
[ "$#" -eq 0 ] || usage
[ -n "$repo" ] && [[ $sha =~ ^[0-9a-f]{40}$ ]] || usage
[[ $want_e2e =~ ^(true|false)$ && $want_unit =~ ^(true|false)$ ]] || usage

[ "$event" = push ] || no_reuse "a ${event:-unknown} run always runs CI and E2E"

pulls=$(gh api "repos/$repo/commits/$sha/pulls") || no_reuse "cannot read the PRs of ${sha:0:7}"
merged=$(jq -c --arg sha "$sha" '[.[] | select(.merged_at != null and .merge_commit_sha == $sha)]' <<<"$pulls" 2>/dev/null) \
  || no_reuse "cannot read the PRs of ${sha:0:7}"
count=$(jq length <<<"$merged")
[ "$count" -eq 1 ] || no_reuse "$count merged PRs have ${sha:0:7} as their merge commit, not 1"
number=$(jq -r '.[0].number' <<<"$merged")
head=$(jq -er '.[0].head.sha | select(test("^[0-9a-f]{40}$"))' <<<"$merged" 2>/dev/null) \
  || no_reuse "PR #$number has no head commit"

commit=$(gh api "repos/$repo/git/commits/$sha") || no_reuse "cannot read commit ${sha:0:7}"
tree=$(jq -er '.tree.sha' <<<"$commit") || no_reuse "commit ${sha:0:7} has no tree"
parent=$(jq -er '.parents[0].sha' <<<"$commit") || no_reuse "commit ${sha:0:7} has no parent"
head_commit=$(gh api "repos/$repo/git/commits/$head") || no_reuse "cannot read PR #$number's head ${head:0:7}"
head_tree=$(jq -er '.tree.sha' <<<"$head_commit") || no_reuse "PR #$number's head ${head:0:7} has no tree"
[ "$tree" = "$head_tree" ] || no_reuse "the tree of ${sha:0:7} differs from PR #$number's head ${head:0:7}"

compare=$(gh api "repos/$repo/compare/$parent...$head") || no_reuse "cannot compare ${parent:0:7} with ${head:0:7}"
status=$(jq -er '.status' <<<"$compare") || no_reuse "cannot compare ${parent:0:7} with ${head:0:7}"
case "$status" in
  ahead | identical) ;;
  *) no_reuse "PR #$number's head ${head:0:7} compares as $status with ${parent:0:7}, so it was tested on a stale base" ;;
esac

runs_query="runs?head_sha=$head&event=pull_request&per_page=100"
ci_runs=$(gh api "repos/$repo/actions/workflows/ci.yml/$runs_query") || no_reuse "cannot read CI runs of ${head:0:7}"
ci=$(deciding_run "$head" <<<"$ci_runs" 2>/dev/null) || no_reuse "cannot read CI runs of ${head:0:7}"
ci_conclusion=$(jq -r .conclusion <<<"$ci")
[ "$ci_conclusion" = success ] || no_reuse "CI on PR #$number's head ${head:0:7} is $ci_conclusion"
ci_id=$(jq -r .id <<<"$ci")

jobs=$(gh api "repos/$repo/actions/runs/$ci_id/jobs?per_page=100") || no_reuse "cannot read the jobs of CI run $ci_id"
test_conclusion=$(jq -r '[.jobs[] | select(.name == "test")] | if length == 1 then .[0].conclusion // "pending" else "missing" end' <<<"$jobs" 2>/dev/null) \
  || no_reuse "cannot read the jobs of CI run $ci_id"
case "$test_conclusion" in
  success) ;;
  skipped) [ "$want_unit" = false ] || no_reuse "Deploy's scope wants the unit tests that PR #$number's CI run $ci_id skipped" ;;
  *) no_reuse "the test job of PR #$number's CI run $ci_id is $test_conclusion" ;;
esac

e2e_runs=$(gh api "repos/$repo/actions/workflows/e2e.yml/$runs_query") || no_reuse "cannot read E2E runs of ${head:0:7}"
e2e=$(deciding_run "$head" <<<"$e2e_runs" 2>/dev/null) || no_reuse "cannot read E2E runs of ${head:0:7}"
e2e_conclusion=$(jq -r .conclusion <<<"$e2e")
case "$e2e_conclusion" in
  success) ;;
  skipped) [ "$want_e2e" = false ] || no_reuse "Deploy's scope wants the e2e that PR #$number never ran" ;;
  *) no_reuse "E2E on PR #$number's head ${head:0:7} is $e2e_conclusion" ;;
esac

decide true "PR #$number's head ${head:0:7} has this tree and passed CI run $ci_id (test $test_conclusion) and E2E ($e2e_conclusion)"
