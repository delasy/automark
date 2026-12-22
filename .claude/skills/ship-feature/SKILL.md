---
name: ship-feature
description: Ships docs/{name}.md unattended from its feature worktree; per part it implements, reviews, fixes and commits, then strips comments, syncs main, opens the PR, releases, waits for CI, merges, waits for the deploy and smoke-checks production. Resumes from the ledger; usually run by start-feature.
argument-hint: "{name}"
allowed-tools: Bash Read Write Skill Agent ExitWorktree Monitor
---

# Ship Feature

You orchestrate per `.claude/guidance/feature-pipeline.md`: § Long commands, § Bounds and its stop line apply to every step below. `$S` is `./scripts`, `<C>` is its § Subagent contract, `<stage>` is `$S/state.sh {name} get .stage`. Read `$S/state.sh {name} summary` and start at the first phase not `ok` or `skip`. Every step ends with `$S/state.sh {name} phase <id> <ok|fail|skip> "<its verdict line>"`.

## 1. Parts (`part-NN`)

The parts are the files `docs/{name}.md` § Parts lists, in order; without § Parts the whole spec is part `01`. For each part without a checkpoint:

1. **Build.** Spawn `implementer`: "Implement `<part path>` (context: `docs/{name}.md`) for run {name}, part NN. Stage: <stage>. <C>". When `git status --porcelain` already shows changes, add "The working tree holds an earlier attempt at this part; finish it."
2. **Diff.** `$S/diff.sh {name} part-NN` → `OK: <diff path> — <f> files, …`. `0 files` counts as an implementer `FAIL:`.
3. **Review.** Spawn `reviewer`: "Review `<diff path>` against `<part path>`. Stage: <stage>. <C>". Write its reply verbatim to `.factory/{name}/review-NN.md`.
4. **Fix**, when the review starts `FAIL:`: spawn `implementer`: "Fix the blocker and high findings in `.factory/{name}/review-NN.md` for `<part path>`. Stage: <stage>. <C>". When it fixed a blocker, `$S/diff.sh {name} part-NN-r2`, then spawn `reviewer`: "Re-review `<new diff path>` (previous diff `<diff path>`, previous review `.factory/{name}/review-NN.md`) against `<part path>`. Stage: <stage>. <C>", saved as `review-NN-r2.md`, and one more fix round for what it reports. A blocker still open after that stops the run.
5. **Follow-ups.** Add each finding left open (mediums, lows, highs not fixed, `Rejected:` lines excluded) and each `Follow-up:` line from the implementer: `$S/state.sh {name} add followups "<severity> <file:line> <title> — <fix>"`.
6. **Commit.** `$S/commit-push.sh {name} "<imperative subject for the part>"` → `OK: <sha> pushed …`. `FAIL: hook — log: <path>` → spawn `implementer`: "The commit hook rejected run {name}'s commit: `<path>`. Fix the cause. Stage: <stage>. <C>", then commit again. Then `$S/state.sh {name} part NN <sha>`.

## 2. Strip (`strip`)

`./dx.sh bun run strip-comments --run {name} --apply`. Its `OK:` line with 0 comments → `skip`. A `FAIL:` naming `#debug-agent-start` → `$S/strip-debug.sh` and once more; any other `FAIL:` → `add followups "low strip-comments: <line>"` and `skip`. Otherwise `$S/commit-push.sh {name} "Strip comments"`, with § 1 step 6's hook fix.

## 3. Sync (`sync`)

`$S/sync-main.sh {name}` → `OK: up to date …` or `OK: merged …`.

- `CONFLICT: <files>` → spawn `implementer`: "Merging `origin/main` into run {name}'s branch stopped on conflicts in <files>. Resolve them. Stage: <stage>. <C>", then `$S/sync-main.sh --continue {name}`.
- `FAIL: <step> — log: <path>` after a committed merge → spawn `implementer` to fix that step from the log, then `$S/commit-push.sh {name} "Fix merge with main"`.
- Still failing after the bound → `$S/sync-main.sh --abort {name}`, then stop.

## 4. PR (`pr`)

1. When `.factory/{name}/shots/` holds `.png` files: `$S/pr.sh shots {name}` prints one Markdown image line per shot.
2. Write `.factory/{name}/pr-body.md` per feature-pipeline.md § PR description, from the spec, `.factory/{name}/review-*.md`, the implementer replies and `$S/state.sh {name} get .followups`.
3. `$S/pr.sh create {name} "<title>"` → `OK: #<n> <url>`, a draft. The title follows `.claude/skills/commit-name/SKILL.md` § Flow step 4.

## 5. Release (`release`)

`grep -m1 '^Release:' docs/{name}.md`. `Release: no` → `skip`. `Release: yes` → Skill `release-feature {name}` → `OK: <version> — <title>`, then `$S/commit-push.sh {name} "Release <version>"`.

## 6. Ready and CI (`ready`, `ci`)

1. `$S/pr.sh refresh {name}`, then `$S/pr.sh ready {name}` → `OK: #<n> ready[, labeled e2e]`.
2. `$S/wait-ci.sh {name}`.
   - `CI pass` → `ci ok`.
   - `CI fail: <jobs> — runs: <ids>` → spawn `implementer`: "CI failed on run {name}'s PR: <jobs>. Read `gh run view <id> --log-failed` for each of <ids> and fix the cause. Stage: <stage>. <C>", then `$S/commit-push.sh {name} "Fix CI: <what>"` and wait again. Count rounds in `.ci_fixes`.
   - `CI timeout` or `CI error` → wait once more, then stop.

## 7. Merge (`infra`, `merge`)

1. `git diff --name-only origin/main...HEAD -- packages/iac/` prints nothing → `infra skip`. Otherwise feature-pipeline.md § Infra apply's before-merge steps → `infra ok`; `FAIL:` → stop.
2. `$S/pr.sh merge {name}` → `OK: merged #<n> as <sha>`.
   - `FAIL: behind origin/main …` or `FAIL: version …` → § 3, then § 5 again (it bumps past main's new version) when the spec says `Release: yes`, then § 6 step 2, then merge again. Count rounds in `.syncs`.
   - Any other `FAIL:` → stop.

## 8. Deploy (`deploy`, `smoke`, `infra-post`)

1. `$S/wait-deploy.sh {name}` → `DEPLOY pass …` → `deploy ok`. `fail`, `timeout` or `error` → `add followups "blocker production deploy: <line>"`, `deploy fail`.
2. **Smoke**, only after `DEPLOY pass`: the origin is the `Production:` line of `CLAUDE.md`. `curl -sS -o /dev/null -w '%{http_code}' <origin>/api/ready` must print `200`, and each route the spec adds or changes must answer below `400` (a signed-in route redirects). A miss → `add followups "blocker smoke: <url> answered <code>"`, `smoke fail`. Otherwise `smoke ok`.
3. `infra-post`: `infra` was `skip` → `skip`. Otherwise feature-pipeline.md § Infra apply's after-deploy steps; `FAIL: blocked` → stop, any other `FAIL:` → `add followups "blocker infra apply: <line>"`.

## 9. Finish (`cleanup`)

1. Rewrite `.factory/{name}/pr-body.md` with the final follow-ups, then `$S/pr.sh refresh {name}`.
2. When `.factory/{name}/items.md` exists, spawn `general-purpose`: "Run `.claude/skills/start-followups/SKILL.md` § Close-out for run {name}. <C>".
3. `$S/run-dir.sh out {name}`, then `phase cleanup ok`, then ExitWorktree with `keep` if this session entered the worktree, then `cd <main_root> && ./scripts/worktree.sh remove {name} --force` (`main_root` is `$S/state.sh {name} get .main_root`, read before leaving). A `FAIL:` from `run-dir.sh out` keeps the worktree.
4. Reply, at most 4 lines:

```
OK: shipped {name} — #<n> <url> merged as <sha7>, deploy <status>, smoke <status>
Version: <version, or no release>
Follow-ups: <k> in the PR
```

5. When `{name}` does not start with `followups-` and a follow-up is a `blocker` (production included), or a `high` in a protected area (`stage.md`), invoke Skill `start-followups {name}` from the main checkout and add its reply.
