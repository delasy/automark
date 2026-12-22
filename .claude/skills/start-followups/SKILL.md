---
name: start-followups
description: Fixes the open follow-ups that merged factory PRs left in their Follow-ups section; triages each against origin/main and the stage, fixes the real ones in one unreleased PR shipped through ship-feature, and ticks the source boxes. Never asks; run after merges or by ship-feature.
argument-hint: "[<run name or PR number>…]"
allowed-tools: Bash Read Write Skill Agent EnterWorktree ExitWorktree Monitor
---

# Start Follow-ups

You orchestrate per `.claude/guidance/feature-pipeline.md`; `<C>` is its § Subagent contract. Steps 1 to 3 are read-only on code and run from the main checkout.

## 1. Sources

1. In a feature worktree → print `Run /start-followups from the main checkout.` and stop.
2. `./scripts/free-slug.sh --claim followups-<date -u +%Y%m%d-%H%M>` prints `{name}` and claims `.factory/{name}/`. `./scripts/stage.sh` gives `<stage>`.
3. Sources: each argument as a PR number, or as a run name whose PR is `gh pr list --state merged --head worktree-<run> --json number`; without arguments, the PRs of `gh pr list --state merged --limit 50 --json number,headRefName,mergedAt` merged in the last 14 days whose head starts with `worktree-` but not `worktree-followups-`.

## 2. Gather and triage

1. Spawn `general-purpose`: "Write `.factory/{name}/items.md`: for PRs <numbers>, read `gh pr view <n> --json body,url` and list every unchecked `- [ ]` line under its `## Follow-ups` heading as `F<k> #<n> <the line verbatim, without the box>`, merging duplicates across PRs into one item that keeps every `#<n>`. Reply `OK: <k> items from <p> PRs`. <C>". `OK: 0 items` → print `OK: no open follow-ups in <sources>`, `rm -r .factory/{name}`, stop.
2. Spawn one `general-purpose` per 5 items, all in one message: "Triage items <F ids> of `.factory/{name}/items.md` against `origin/main` (`git fetch origin main`, then read code only through `git show origin/main:<path>` and `git grep <pattern> origin/main`). Per item: `REAL` (still present: `file:line` on origin/main, impact, the smallest fix naming its files), `FALSE_POSITIVE` or `ALREADY_FIXED`, each with its evidence. A product or design call inside a fix is yours to make: take the simplest choice that serves users at stage <stage> and name it. Evidence goes in `.factory/{name}/triage/<first id>.md`. Reply `OK: <n> verdicts`, then one line per item: `F<k> REAL <severity> <file:line> <title> — <fix> (<files>)[ — decided: <choice>]` or `F<k> FALSE_POSITIVE|ALREADY_FIXED — <why>`. <C>". A `FAIL:` or missing verdict → re-run that batch once; still missing → the item is dropped as `no verdict`.
3. **Select**, without asking: every `REAL` item is fixed, except, below `established`, a `low` outside the protected areas (`stage.md`) whose fix spans more than 3 files, which is dropped as `not worth it at <stage>`. Append to `items.md` a `## Verdicts` section: one line per item, `F<k> fix — <verdict line>` or `F<k> drop — <reason>`.
4. Nothing to fix → § Close-out with no fix PR, then reply its line and stop.

## 3. Spec

Write `docs/{name}.md`:

```md
Kind: bug
Release: no — follow-ups of #<n>, …

# Follow-ups of #<n>, …

<One line per source PR: what it shipped.>

## Decisions

- <each `decided:` choice, as `<item> → <choice> — <why>`>

## Acceptance

- [ ] F<k>: <title> — <fix>, at `<file:line>` (#<n>; evidence `.factory/{name}/triage/<file>.md`)
```

## 4. Ship

1. `mkdir -p .factory/{name}/logs`, then `./scripts/worktree.sh create {name} >.factory/{name}/logs/worktree-create.log 2>&1` with Bash `run_in_background`; non-zero exit → print `FAIL: worktree — log: <path>` and stop.
2. EnterWorktree with `path` `<main root>/.worktrees/{name}`, then `./scripts/run-dir.sh in {name}` (carries the spec, `items.md` and `triage/`).
3. `./scripts/state.sh {name} init followups "Follow-ups of #<n>, …"`, `./scripts/state.sh {name} put .stage "<stage>"`, `./scripts/state.sh {name} phase setup ok "worktree-{name}"`, `./scripts/state.sh {name} phase plan ok "<f> follow-ups to fix, <d> dropped"`.
4. Invoke Skill `ship-feature {name}`. It runs § Close-out once merged and prints the final reply; add nothing after it.

## Close-out

`<pr>` is the follow-ups PR's number (`./scripts/state.sh {name} get .pr.number`), absent when nothing was fixed. For each source PR in `.factory/{name}/items.md`: `gh pr view <n> --json body --jq .body` to a file under `.factory/{name}/`, then, for each of its items, turn the item's `- [ ] <line>` into `- [x] <line> — fixed in #<pr>` when it was fixed and its Acceptance row was not left open in the follow-ups PR's own `## Follow-ups`, or `- [x] <line> — dropped: <reason>` when it was dropped; write it back with `gh pr edit <n> --body-file <file>`. A line that no longer matches is skipped. Reply `OK: closed <c> items in <p> PRs`.
