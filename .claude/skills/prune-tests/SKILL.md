---
name: prune-tests
description: Deletes low-value tests (flaky without a cause, mirror, duplicate, library, dead-code, copy) one lane per PR, keeping coverage thresholds green, and ships each PR through ship-feature unattended; batch mode takes a lane and test files or an audit file, --routine sweeps every lane.
argument-hint: "<lane> <test files…|audit file> | --routine"
allowed-tools: Bash Write Skill Agent EnterWorktree ExitWorktree Monitor
---

# Prune Tests

Delete the tests that no longer earn their run, one lane per PR. You orchestrate per `.claude/guidance/feature-pipeline.md`; `<C>` is its § Subagent contract. A lane is `e2e` (the Playwright specs, `apps/web/tests/*.spec.ts`) or one vitest workspace such as `apps/api`.

## Categories

Each removal names one, and the rule it breaks in `shared-rule.md` or the lane's rule file:

- `flaky`: fails intermittently, and no root cause is found.
- `mirror`: restates the implementation or asserts only mock calls.
- `duplicate`: a test that stays proves the same behavior at the same layer.
- `library`: tests a library, zod schema, constant or catalogue row, not our behavior.
- `dead-code`: reaches source nothing else uses; the source goes too.
- `copy`: asserts static copy, CSS or geometry beyond what the lane's rule file allows.

## 1. Lanes

In a feature worktree → print `Run /prune-tests from the main checkout.` and stop. Batch: the first argument is the lane, then its test files or one audit file. `--routine`: `e2e` plus each workspace directory `git grep -l '"test": "vitest' -- 'apps/*/package.json' 'packages/*/package.json'` lists. Neither → print `Usage: /prune-tests <lane> <test files…|audit file> | --routine` and stop.

## 2. Per lane, one at a time

1. `./scripts/free-slug.sh --claim prune-<lane, / as ->-<date -u +%Y%m%d-%H%M>` prints `{name}`. Copy an audit file to `.factory/{name}/audit.md`. `mkdir -p .factory/{name}/logs`, then `./scripts/worktree.sh create {name} >.factory/{name}/logs/worktree-create.log 2>&1` with Bash `run_in_background`; EnterWorktree with `path` `<main root>/.worktrees/{name}`; `./scripts/run-dir.sh in {name}`. A failure → print `FAIL: <lane>: <step>` and go to the next lane.
2. Spawn `general-purpose`: "List lane `<lane>`'s prune candidates in `.factory/{name}/candidates.md`, judging each case against the test rules in `.claude/guidance/shared-rule.md` and the lane's rule file. Batch: only <the test files, or the rows of `.factory/{name}/audit.md`>. Routine: tests added or changed in the last 30 days, tests CI reported flaky in that window (`gh run list --status failure`), and skipped or sleeping tests. One row per case: `<file>:<line> <case> — <category from .claude/skills/prune-tests/SKILL.md § Categories> — <evidence>`, plus `— survivor <file>:<line>` for a duplicate; never both sides of a duplicate. At most 400 cases or 20 files, the most certain first. Edit nothing else. Reply `OK: <c> cases in <f> files`. <C>". `0 cases` or `FAIL:` → leave the worktree (ExitWorktree `keep`, `cd <main root> && ./scripts/worktree.sh remove {name} --force`), print the line, next lane.
3. Write `docs/{name}.md`:

   ```md
   Kind: chore
   Release: no — test pruning

   # Prune <lane> tests

   Prune the cases in `.factory/{name}/candidates.md` per `.claude/skills/prune-tests/SKILL.md` § Pruning rules, and list each change in `.factory/{name}/pruned.md`.

   ## Acceptance

   - [ ] Every listed case is removed, rewritten or kept with a reason in `pruned.md`.
   - [ ] Coverage thresholds and every gate of the lane stay green.
   ```

4. `./scripts/state.sh {name} init chore "Prune <lane> tests"`, `./scripts/stage.sh` → `./scripts/state.sh {name} put .stage "<line>"`, `phase setup ok`, `phase plan ok "candidates.md"`, then Skill `ship-feature {name}` and print its first line.

## Pruning rules

- The list is an estimate: read each case and re-judge it before acting.
- Delete a `duplicate` only while its survivor exists and stays.
- `dead-code`: grep the whole repo first; delete the source and the tests that reach only it, and keep (saying so) anything still referenced.
- A case that alone covers a line goes only after a real test at the right layer covers it; otherwise keep it and note the line. Never lower a threshold or add an exclusion.
- Rewrite a case worth keeping per the test rules instead of deleting it; add nothing else.

## Reply

One line per lane: its PR link and the `pruned.md` counts, or its `FAIL:` line. Then `OK: pruned <lanes>` or `FAIL: <reason>`.
