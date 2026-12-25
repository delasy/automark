#!/usr/bin/env bash
set -uo pipefail
. "$(dirname "$0")/factory-name.sh" || exit 2

usage() { echo "usage: tf-apply.sh [--plan-only] [--pre-deploy | --dev] {name}" >&2; exit 2; }
fail() { echo "FAIL: $*"; exit 1; }

plan_only=0 pre_deploy=0 dev=0
while [ "$#" -gt 1 ]; do
  case "$1" in
    --plan-only) plan_only=1 ;;
    --pre-deploy) pre_deploy=1 ;;
    --dev) dev=1 ;;
    *) usage ;;
  esac
  shift
done
[ "$#" -eq 1 ] || usage
[ "$pre_deploy" = 0 ] || [ "$dev" = 0 ] || usage
name=$1
( require_name "$name" 96 ) 2>/dev/null || fail "bad name '$name': a run name or a content slug, at most 96 characters"

ASSETS='^module[.]static_assets[.]aws_s3_object[.]asset\['
KEPT_ASSETS='^module[.]static_assets[.]aws_s3_object[.]asset\["email/'
DOMAINS='^module[.]worker_domains([.]|\[)'
CDN_MODULE='^module[.]static_assets[.]'
DEPLOY_SECRETS='^module[.]github_actions[.]github_actions_environment_secret[.]this\["WORKER_SECRETS_JSON"\]$'
PROVIDERS='registry[.]terraform[.]io/(cloudflare/cloudflare|hashicorp/(aws|random)|integrations/github)'
MAX_ASSET_DELETES=30
SHOWN=20
LOCK_TIMEOUT=5m
STALE_LOCK_MINUTES=60
ENV=prod
[ "$dev" = 0 ] || ENV=dev
ENV_DIR=packages/iac/environments/$ENV

here=$(cd "$(dirname "$0")" && pwd)
root=$(git rev-parse --show-toplevel)
common=$(git rev-parse --path-format=absolute --git-common-dir)
main=$(dirname "$common")
cd "$root" || fail "cd $root"

tfvars="$main/$ENV_DIR/terraform.tfvars"
[ -r "$tfvars" ] || fail "no credentials file at $tfvars"
[ -n "${AWS_PROFILE:-}" ] || fail "AWS_PROFILE is not set: pass the ~/.aws/credentials profile that holds the Terraform state bucket's keys (README, Production checklist, step 2); found: $(sed -nE 's/^\[(.+)\]$/\1/p' ~/.aws/credentials 2>/dev/null | paste -sd, - | sed 's/,/, /g')"

exec 9>"$common/factory-terraform.lock"
flock -w 1800 9 || fail "another tf-apply held the lock for 30 minutes"

sha=$(git rev-parse --verify 'HEAD^{commit}') || fail "no commit at HEAD"
short=${sha:0:7}

if [ "$plan_only" = 0 ]; then
  holder=$("$here/release-lock.sh" status 9>&-) || fail "release-lock.sh status"
  if [ "$pre_deploy" = 1 ]; then
    [ "$holder" = "held by $name" ] || fail "--pre-deploy needs the release lock held by $name; it is $holder"
    holder_path=$(sed -n 2p "$common/factory-release.lock/owner" 2>/dev/null)
    [ "$holder_path" = "$root" ] || fail "--pre-deploy needs the release lock held from this checkout; $name holds it from ${holder_path:-an unknown path}"
  else
    [ "$dev" = 1 ] || [ "$holder" = free ] || [ "$holder" = "held by $name" ] || fail "release lock is $holder: another run may have applied what origin/main lacks"
  fi
  git fetch --quiet origin main 9>&- || fail "git fetch origin main"
  git merge-base --is-ancestor origin/main HEAD \
    || fail "HEAD is behind origin/main; a plan from here would delete live images. Run sync-main.sh, or sync-main.sh --fresh after a merge"
  if [ "$pre_deploy" = 1 ]; then
    number=$("$here/state.sh" "$name" get '.pr.number // empty' 2>/dev/null 9>&-)
    [ -n "$number" ] || fail "--pre-deploy needs a PR in run.json; run pr.sh create first"
    head=$(gh pr view "$number" --json headRefOid --jq .headRefOid 2>/dev/null 9>&-) || fail "gh pr view #$number"
    [ "$head" = "$sha" ] || fail "local HEAD $short differs from the PR head ${head:0:7}; push first"
    ci=$("$here/wait-ci.sh" "$name" "$number" 9>&-) || fail "checks are not all green on $short: $ci"
  elif [ "$sha" != "$(git rev-parse origin/main)" ]; then
    fail "HEAD $short is ahead of origin/main; a full apply runs only what has merged. Run sync-main.sh --fresh after the merge"
  fi
fi

umask 077
base="$root/$ENV_DIR/.terraform"
mkdir -p "$base" || fail "mkdir $base"
rm -rf "$base"/tf-apply.*
tmp=$(mktemp -d "$base/tf-apply.XXXXXX") || fail "mktemp"
trap 'rm -rf "$tmp"' EXIT
trap 'exit 130' INT TERM HUP
git archive "$sha" packages/iac | tar -x -C "$tmp" || fail "git archive $short"

tf() { ./dx.sh terraform -chdir="$tmp/$ENV_DIR" "$@" 9>&-; }
# A required variable missing from the tfvars names each one (names only, never values), so the fix is plain.
why() {
  local missing
  missing=$(grep -oE 'input variable "[A-Za-z0-9_-]+" is not set' "$tmp/log" | cut -d'"' -f2 | sort -u | paste -sd, - | sed 's/,/, /g')
  if [ -n "$missing" ]; then
    echo "Error: No value for required variable: $missing missing from $tfvars (the main checkout's credentials file)"
  else
    grep -m1 '^Error:' "$tmp/log" || tail -1 "$tmp/log"
  fi
}

read -r -d '' GUARD <<'JQ'
def safe: ["no-op", "create", "read", "update"];
def all_safe: all(.[]; . as $a | safe | index($a) != null);
def has_delete: index("delete") != null;
def asset_delete: . == ["delete"] or . == ["delete", "create"] or . == ["create", "delete"];
def deletable: (.address | test($assets)) and ((.address | test($kept)) | not);
def changed: .change.actions != ["no-op"];
def protected: .type as $t | ["cloudflare_r2_bucket_lifecycle", "cloudflare_r2_bucket_lock", "aws_s3_bucket_lifecycle_configuration"] | index($t) != null;
def exposes_bucket: (.type == "cloudflare_r2_managed_domain" and .change.after.enabled != false)
  or (.type == "cloudflare_r2_custom_domain" and (.address | test($cdn_module) | not));
def owner_update: (.change.actions | index("update") != null)
  and (.type == "cloudflare_account_token"
    or ((.type == "github_actions_secret" or .type == "github_actions_environment_secret")
      and (.address | test($deploy_secrets) | not)));
def line: "\(.change.actions | join("+")) \(.address)" + (if .deposed then " deposed \(.deposed)" else "" end);

(.resource_changes // [] | map(select(.mode != "data"))) as $managed
| ($managed | map(select(changed))) as $changes
| ($managed | map(select(.change.importing != null))) as $imports
| ($managed | map(select(.previous_address != null))) as $moves
| ($managed | map(select(
    if deletable then ((.change.actions | asset_delete) or (.change.actions | all_safe)) | not
    else (.change.actions | all_safe | not) or (.deposed != null)
      or (changed and (protected or exposes_bucket)) or owner_update
    end))) as $blocked
| ([.configuration // {} | .. | objects | select(has("provisioners")) | "\(.address // "a resource") (provisioner)"] | unique) as $provisioners
| (.resource_drift // [] | map(select(
    (.change.actions | has_delete or index("forget") != null) and (deletable | not)))) as $drift
| ($managed | map(select(deletable and (.change.actions | has_delete)))) as $asset_deletes
| {
    ok: (
      ($blocked | length) == 0
      and ($provisioners | length) == 0
      and ($drift | length) == 0
      and (.errored == false)
      and ($targeted or .complete == true)
      and ((.deferred_changes // []) | length) == 0
      and (.applyable == true or (($changes | length) == 0 and ($imports | length) == 0 and ($moves | length) == 0))
    ),
    no_changes: (.applyable == false),
    count: (($changes | length) + ($imports + $moves | unique_by(.address) | map(select(.change.actions == ["no-op"])) | length)),
    tally: ([($changes | group_by(.change.actions | join("+"))[] | "\(length) \(.[0].change.actions | join("+"))"),
      (if ($imports | length) > 0 then "\($imports | length) import" else empty end),
      (if ($moves | length) > 0 then "\($moves | length) move" else empty end)] | join(", ")),
    changes: ($changes | map(line)),
    blocked: (($blocked | map("\(.address) (\(.change.actions | join("+")))")) + $provisioners),
    drift: ($drift | map("\(.address) (drifted away)")),
    asset_deletes: ($asset_deletes | map(.address)),
    held: ($changes | map(select(.change.actions | has_delete)) | map(line)),
    left_out: ($changes | map(select((.address | test($domains)) and (.change.actions | has_delete | not))) | map(line)),
    targets: ($managed | map(select(
      if .change.actions == ["no-op"] then .previous_address != null or .change.importing != null
      else (.address | test($domains) | not) and (.change.actions | has_delete | not)
      end) | .address, (.previous_address // empty)) | unique),
    domains_changed: ($changes | map(select(.address | test($domains)) | .address))
  }
JQ

guard() {
  jq -c --arg assets "$ASSETS" --arg kept "$KEPT_ASSETS" --arg domains "$DOMAINS" --arg cdn_module "$CDN_MODULE" \
    --arg deploy_secrets "$DEPLOY_SECRETS" --argjson targeted "$1" "$GUARD" "$2" 2>/dev/null
}
field() { jq -r "$1" <<<"$verdict"; }
shortlist() {
  jq -r --argjson shown "$SHOWN" 'length as $n | .[:$shown] | join("; ") + (if $n > $shown then "; +\($n - $shown) more" else "" end)'
}

record_file="$root/.factory/$name/tf-apply.txt"
pass="$ENV full"
[ "$pre_deploy" = 0 ] || pass="$ENV pre-deploy"
[ "$plan_only" = 0 ] || pass="$pass plan-only"
planned='[]' held='[]' left_out='[]' blocked='[]'
section() {
  [ "$(jq length <<<"$2")" -gt 0 ] || return 0
  echo "-- $1"
  jq -r '.[]' <<<"$2"
}
record() {
  mkdir -p "$(dirname "$record_file")" || return 0
  {
    echo "== $(date -u +%Y-%m-%dT%H:%M:%SZ) $pass $short: $1"
    jq -r '.[]' <<<"$planned"
    section "held back for the full apply" "$held"
    section "left out of this pass" "$left_out"
    section "blocked" "$blocked"
    echo
  } >>"$record_file"
}
finish_fail() { record "FAIL: $*"; fail "$*"; }
finish_ok() { record "OK: $*"; echo "OK: $*"; exit 0; }

check_config() {
  local backend providers
  backend=$(git diff --name-only origin/main "$sha" -- "$ENV_DIR/backend.hcl" "$ENV_DIR/backend.tf" 2>/dev/null) \
    || finish_fail "could not compare the backend with origin/main"
  providers=$(grep -E '^[[:space:]]*provider\b' "$tmp/$ENV_DIR/.terraform.lock.hcl" 2>/dev/null \
    | grep -Evx "provider \"$PROVIDERS\" \{" | sed 's/ *{.*$//')
  blocked=$(jq -n --arg backend "$backend" --arg providers "$providers" '
    def listed($why): split("\n") | map(select(length > 0) | "\(.) (\($why))");
    ($backend | listed("differs from origin/main")) + ($providers | listed("not an allowed provider"))')
  [ "$(jq length <<<"$blocked")" -eq 0 ] || finish_fail "blocked $(shortlist <<<"$blocked")"
}

clear_stale_lock() {
  local id created age
  grep -q 'Error acquiring the state lock' "$tmp/log" || return 1
  id=$(sed -nE 's/^[[:space:]]+ID:[[:space:]]+([^[:space:]]+)[[:space:]]*$/\1/p' "$tmp/log" | head -n 1)
  created=$(sed -nE 's/^[[:space:]]+Created:[[:space:]]+([0-9-]+ [0-9:]+)(\.[0-9]+)? ([+-][0-9]{4}).*/\1 \3/p' "$tmp/log" | head -n 1)
  { [ -n "$id" ] && [ -n "$created" ] && created=$(date -u -d "$created" +%s 2>/dev/null); } \
    || finish_fail "terraform plan: the state is locked and the lock info is unreadable"
  age=$((($(date +%s) - created) / 60))
  [ "$age" -ge "$STALE_LOCK_MINUTES" ] \
    || finish_fail "state locked by a run that started $age minutes ago (lock $id); retry after it ends"
  tf force-unlock -force "$id" >"$tmp/log" 2>&1 || finish_fail "terraform force-unlock $id: $(why)"
  extras="$extras; cleared a stale state lock ($age minutes old)"
}

run_plan() {
  tf plan -input=false -no-color -lock-timeout="$LOCK_TIMEOUT" -var-file="$tfvars" -out="$tmp/tfplan" "$@" >"$tmp/log" 2>&1
}

plan_and_read() {
  run_plan "$@" || { clear_stale_lock && run_plan "$@"; } || finish_fail "terraform plan: $(why)"
  tf show -json "$tmp/tfplan" >"$tmp/plan.json" 2>"$tmp/log" || finish_fail "terraform show: $(why)"
}

extras=""
check_config
tf init -backend-config=backend.hcl -input=false -no-color -reconfigure -lockfile=readonly >"$tmp/log" 2>&1 \
  || finish_fail "terraform init: $(why)"
plan_and_read
verdict=$(guard false "$tmp/plan.json") || finish_fail "could not read the plan at $short"
planned=$(field .changes)

over_cap=""
deletes=$(field '.asset_deletes | length')
if [ "$deletes" -gt "$MAX_ASSET_DELETES" ]; then
  over_cap="$deletes asset deletes, over the cap of $MAX_ASSET_DELETES"
fi
if [ "$(field .ok)" != true ]; then
  blocked=$(field '.blocked + .drift')
  [ "$(jq length <<<"$blocked")" -gt 0 ] || finish_fail "plan at $short is errored, incomplete or deferred"
  finish_fail "blocked $(shortlist <<<"$blocked")${over_cap:+; $over_cap}"
fi
if [ -n "$over_cap" ]; then
  blocked=$(field '.asset_deletes')
  finish_fail "blocked $over_cap: $(shortlist <<<"$blocked")"
fi

if [ "$pre_deploy" = 1 ]; then
  held=$(field .held)
  left_out=$(field .left_out)
  held_n=$(jq length <<<"$held")
  left_n=$(jq length <<<"$left_out")
  if [ "$held_n" -gt 0 ]; then
    extras="$extras; held back $held_n asset delete$([ "$held_n" = 1 ] || echo s) for the full apply"
  fi
  if [ "$left_n" -gt 0 ]; then
    extras="$extras; left out $left_n module.worker_domains change$([ "$left_n" = 1 ] || echo s)"
  fi
  mapfile -t targets < <(field '.targets[]')
  if [ "${#targets[@]}" -eq 0 ]; then
    planned='[]'
    finish_ok "no changes at $short$extras"
  fi
  target_args=()
  for address in "${targets[@]}"; do target_args+=("-target=$address"); done
  plan_and_read "${target_args[@]}"
  verdict=$(guard true "$tmp/plan.json") || finish_fail "could not read the targeted plan at $short"
  planned=$(field .changes)
  if [ "$(field .ok)" != true ]; then
    blocked=$(field '.blocked + .drift')
    [ "$(jq length <<<"$blocked")" -gt 0 ] || finish_fail "targeted plan at $short is errored or deferred"
    finish_fail "blocked $(shortlist <<<"$blocked")"
  fi
  pulled=$(field '.asset_deletes + .domains_changed | unique')
  if [ "$(jq length <<<"$pulled")" -gt 0 ]; then
    blocked=$pulled
    finish_fail "a pre-deploy target pulled in what this pass must leave out: $(shortlist <<<"$pulled")"
  fi
fi

if [ "$(field .no_changes)" = true ]; then
  finish_ok "no changes at $short$extras"
fi
if [ "$plan_only" = 1 ]; then
  finish_ok "plan only at $short: $(field .tally)$extras"
fi
tf apply -input=false -no-color -lock-timeout="$LOCK_TIMEOUT" "$tmp/tfplan" >"$tmp/log" 2>&1 \
  || finish_fail "terraform apply at $short: $(why); state may be partial, re-plan before anything else"
count=$(field .count)
finish_ok "applied $count change$([ "$count" = 1 ] || echo s) at $short ($(field .tally))$extras"
