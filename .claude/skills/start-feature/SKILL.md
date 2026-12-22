---
name: start-feature
description: Takes a rough idea or bug report to production unattended; triages it, creates its worktree, plans the spec without questions, then ships it through review, PR, CI, merge, deploy and a production smoke check. Also resumes a stopped run.
argument-hint: "[--bug|--feature] <idea or bug report> | {name} to resume"
allowed-tools: Bash Read Write Skill Agent EnterWorktree ExitWorktree Monitor
---

# Start Feature

You orchestrate for the whole session per `.claude/guidance/feature-pipeline.md`, which applies to every skill this one runs. `$S` is `./scripts`.

## 1. Resume or start

- **Inside a feature worktree** (`git rev-parse --git-dir` differs from `--git-common-dir`) with `.factory/{name}/run.json`: that `{name}` is the run; go to step 5.
- **Inside a worktree with no run yet**: the slug is the worktree directory's name; run steps 2.1, 4 and 5.
- **In the main checkout, the argument is one slug and `.worktrees/{name}` exists**: EnterWorktree with that absolute `path`, then step 5.
- **Anything else** is a new run from the main checkout. No argument → print `Usage: /start-feature [--bug|--feature] <idea or bug report>.` and stop.

## 2. Triage and name

1. Kind: `bug` when the flag says so or the text reports broken behavior, else `feature`. Don't ask.
2. Name: 2 to 4 words that say what changes (bugs start with `fix`), then `$S/free-slug.sh <words>`; when the argument is exactly the slug of an existing `docs/{name}.md` in the main checkout, `$S/free-slug.sh --spec-ok {name}` instead: that spec is the one to ship.
3. Print `<kind>: {name}`.

## 3. Worktree

1. `mkdir -p .factory/{name}/logs`, then `$S/worktree.sh create {name} >.factory/{name}/logs/worktree-create.log 2>&1` with Bash `run_in_background` (it installs, builds and seeds; rerunning resumes a half-made worktree). Non-zero exit → print `FAIL: worktree — log: <main root>/.factory/{name}/logs/worktree-create.log` and stop.
2. EnterWorktree with `path` `<main root>/.worktrees/{name}`. Refused → print `Worktree ready. Continue with: cd .worktrees/{name} && claude "/start-feature {name}"` and stop.
3. `$S/run-dir.sh in {name}` carries planning done in the main checkout.

## 4. Ledger

1. `$S/state.sh {name} init <kind> "<first line of the idea>"`, then `$S/stage.sh` and `$S/state.sh {name} put .stage "<its line>"`.
2. Write the user's full argument verbatim to `.factory/{name}/input.md` unless `run-dir.sh in` carried one.
3. `$S/sync-main.sh --fresh {name}` with Bash `run_in_background`; `FAIL:` → print it and stop.
4. When `run-dir.sh in` carried `docs/{name}.md`: `$S/state.sh {name} phase plan ok "spec from the main checkout"`.
5. `$S/state.sh {name} phase setup ok "worktree-{name}"`.

## 5. Plan, then ship

1. `$S/state.sh {name} summary`. Unless `plan` is `ok`, invoke Skill `plan-feature` with `{name}`. It ends `OK:` with a spec or `FAIL:`; on `FAIL:` print it and stop.
2. Invoke Skill `ship-feature` with `{name}`. It runs to the end from wherever the ledger stands and prints the final reply. Add nothing after it.

One feature per session and per worktree. Before the switch, write nothing in the main checkout beyond `.factory/{name}/`.
