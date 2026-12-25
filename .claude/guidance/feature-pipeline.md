# Feature pipeline

The shared contract of `start-feature`, `plan-feature`, `ship-feature`, `release-feature`, `start-followups`, `quick-fix` and the two subagents, `implementer` and `reviewer`. `$S` is `./scripts`.

## Stance

- The main session orchestrates: it runs the factory scripts, writes the ledger, the spec's run files and the PR body, and delegates every code read, edit and check to a subagent. It acts on first-line verdicts and keeps its own messages to one line per step.
- Never ask the user. Decide, record the decision (the spec's `## Decisions`, or the PR's), and proceed. Only a resource no agent can create (a paid account, a secret, a legal call) earns a `needs input: <what>` line in the spec's Decisions and the PR body; plan around it where possible, else stop with it.
- Weigh every call against the stage (`stage.md`), read once per run with `$S/stage.sh` and stored as `.stage`; every brief carries that line.

## Run

- `{name}`: a slug from `$S/free-slug.sh`. Worktree `.worktrees/{name}`, branch `worktree-{name}`, created by `$S/worktree.sh create {name}`.
- Spec: `docs/{name}.md` (gitignored, one per checkout), plus `docs/{name}/NN-<slug>.md` per part when split.
- Ledger: `.factory/{name}/run.json`, read and written only through `$S/state.sh` (`summary` shows where a run stands). Everything else a run writes goes under `.factory/{name}/`: `diffs/`, `logs/`, `shots/`, `review-NN.md`, `pr-body.md`.
- Phase ids, in order: `setup`, `plan`, `part-NN` per part, `strip`, `sync`, `pr`, `release`, `ready`, `ci`, `infra`, `merge`, `deploy`, `smoke`, `infra-post`, `cleanup`. Each step records `state.sh {name} phase <id> <ok|fail|skip> "<verdict line>"`; a resumed run starts at the first phase not `ok` or `skip`.

## Subagent contract

Append this to every brief:

> Contract: never ask the user; decide and name the decision in your reply. Reply with a first line `OK: <one line>` or `FAIL: <one line>`, then at most 10 lines; anything longer goes in a file under `.factory/{name}/` whose path the reply names. Run `./dx.sh` only from the checkout root, and keep shell commands simple (no `$( )`, loops or `eval`). A command that can run past 9 minutes runs with Bash `run_in_background`; wait for its completion notice, never poll. Never commit, push, merge, rebase, reset, stash or switch branches, and never touch another worktree.

## Gates

Each subagent runs the gates for what it touched, and fixes what they report:

- Every touched workspace: `./dx.sh bun run turbo run type-check lint --filter=<pkg>`.
- Tests it added or changed: `./dx.sh bun run --cwd <workspace> vitest run <files>` (the `test` script adds coverage, whose thresholds fail on a partial run); Playwright specs: `./dx.sh bun run build`, then `./dx.sh bun run --cwd apps/web playwright test <files>` (it boots its own servers on the dev ports, so stop any dev stack first).
- `packages/iac`: `./dx.sh bun run --cwd packages/iac format`, then `./dx.sh bun run turbo run type-check --filter=@huglead/iac`; `AWS_PROFILE=<profile> $S/tf-apply.sh --plan-only {name}` when a plan matters.
- Workflows: `./dx.sh actionlint -pyflakes=`. Shell scripts: `./dx.sh shellcheck <files>` and `bash -n`.
- The commit hook (`commit-push.sh`) then runs type-check, lint and the affected unit tests; CI runs the rest.

## Long commands

Run these with Bash `run_in_background` and wait for the completion notice: `worktree.sh create`, `sync-main.sh`, `commit-push.sh`, `wait-ci.sh`, `wait-deploy.sh`, `pr.sh merge`, `tf-apply.sh`, `release-lock.sh acquire`, `bun run build`, `bun run dev` and Playwright.

## Bounds

| Failure                                     | Response                                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------- |
| implementer `FAIL:`                         | Re-brief once with the line; still `FAIL:` → stop.                              |
| Review blocker or high                      | Implementer fix round; a fixed blocker gets one re-review. Max 2 rounds.        |
| Commit hook red                             | Implementer fixes from the log, retry. Max 2 rounds.                            |
| Merge conflict or post-merge break          | Implementer resolves, `sync-main.sh --continue`. Max 2 rounds.                  |
| CI red                                      | Implementer fixes from the failed jobs' logs, push. Max 2 rounds.               |
| `pr.sh merge`: behind main or version taken | Sync, re-release when needed, wait CI again. Max 3 times.                       |
| Deploy or smoke check red                   | Fix forward (`stage.md` § Policy, Production failure); never re-run the deploy. |
| `tf-apply.sh` `FAIL: blocked`               | Stop; never retry or work around it.                                            |

A stop sets `.status stopped` and `.stop_reason "<phase>: <line>"`, releases a held release lock, keeps the worktree and PR, and replies `FAIL: <phase> — <line> — resume: /start-feature {name}`.

## Infra apply

Only when the branch changes `packages/iac/`. Before the merge: `$S/release-lock.sh acquire {name}`, then `AWS_PROFILE=<profile> $S/tf-apply.sh --pre-deploy {name}` (needs the lock, HEAD at the PR head and its checks green). After the deploy: `$S/sync-main.sh --fresh {name}`, `AWS_PROFILE=<profile> $S/tf-apply.sh {name}` (the full apply at `origin/main`), `$S/release-lock.sh release {name}`, then `AWS_PROFILE=<profile> $S/tf-apply.sh --dev {name}`. Plan output holds secrets: never paste it into a PR or log.

## Never

`terraform apply`, `plan` or `destroy` by hand; a push to `main`; a rebase or force-push (main comes in by merge through `sync-main.sh`); `--no-verify`; an edit in another worktree; a write to `.claude/settings*.json`.

## PR description

`.factory/{name}/pr-body.md`, written by the orchestrator from the spec, the ledger and the subagent replies, and kept under 3000 characters:

```md
## Scope

<2 to 4 lines: what the user gets, or the bug and its root cause>

## Decisions

- <ambiguity> → <choice> — <why>

## QA

- <flow>: <result>
  <one image line per shot from `pr.sh shots`>

## Follow-ups

- [ ] <severity> `<file:line>` <title> — <fix>

Stage: <the stage line>
```

`## Follow-ups` lists `state.sh {name} get .followups`, or `None.`; `start-followups` reads its open boxes from merged PRs.
