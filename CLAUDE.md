# Automark

Repo facts the guidance in `.claude/` relies on. When guidance and the repo disagree, the repo wins.

Stage: pre-launch (0 users)
Production: https://automark.example

## Commands

- Run every repo command as `./dx.sh <command…>` from inside the checkout (e.g. `./dx.sh bun run type-check`), never with host `node`, `bun` or `terraform`. `dx.sh` starts this checkout's dev container (built from `Dockerfile.dev`) and runs the command there; Node, Bun, Terraform, actionlint, shellcheck, Playwright's Chromium and `agent-browser` come from that image.
- Ports: the container exports `WEB_PORT`, `API_PORT` (web + 1000) and `STATE_PORT` (web + 2000); the main checkout's web port is `DEV_PORT_BASE` (26440) in `scripts/port-offset.sh`, and each worktree gets its own. `./dx.sh` execs without a shell, so read them with `./dx.sh printenv WEB_PORT API_PORT STATE_PORT` and pass literal values and absolute paths. Other host env vars reach the container only through `DX_FORWARD=NAME1,NAME2 ./dx.sh …`.
- Scripts live in the root and per-workspace `package.json` files, wired through `turbo.json`. The root `type-check`, `lint`, `build`, `test` and `test:e2e` span every workspace. A PR's CI is every `pull_request` workflow in `.github/workflows/`.

## Discover, don't assume

- Workspaces: root `package.json` `workspaces` (`apps/*`, `packages/*`), each named `@automark/<dir>`.
- Versions: each workspace's `package.json` and `bun.lock`; container tools are the `ARG`s in `Dockerfile.dev`. The root `package.json` `version` is the product version.
- Cloudflare bindings, Durable Objects, queues and crons: `apps/*/wrangler.jsonc`. Schema: `packages/db/prisma/schema/`.
- Deploy steps and order: `.github/workflows/main.yml` (the `Deploy` workflow, on every push to `main`), which never runs Terraform. Agents apply production only through `scripts/tf-apply.sh`; `apply:prod` is the human path (`.claude/guidance/infra-rule.md`).

## Architecture

- `.claude/guidance/architecture.md` fixes the product's shared names, data model, contracts, build order and which feature owns which files. Read it before planning or building any product feature.

## Rules

- Rules live in `.claude/guidance/*-rule.md`. Before editing, read `shared-rule.md` plus the rule file for each area you touch.
- `.claude/guidance/` also holds `stage.md` (how much risk a change may carry), `ui-craft.md`, `e2e-fixtures.md` and `feature-pipeline.md` (the factory's contract).

## Workflow

- `/start-feature <idea or bug>` takes it to production unattended: plan, build in parts, review, PR, CI, merge, deploy, smoke check. `/start-followups` fixes what merged PRs left open. `/quick-fix` fixes a bug in place.
- Never ask the user during planning: decide, record it under the spec's `## Decisions`, and proceed.
- Specs live at `docs/{name}.md` (gitignored, one copy per checkout). A spec records intent at planning time; the code and `git log` are the current truth.
- Worktrees live in `.worktrees/<name>` on branch `worktree-<name>`, managed by `scripts/worktree.sh`; each has its own ports, dev container and local D1.
- The GitHub PR is the ticket: scope, decisions, QA shots and follow-ups go in its description.
- Agents open every PR as a draft; CI skips drafts. `scripts/pr.sh ready` starts CI (adding the `e2e` label when `scripts/ci-scope.sh` says so), and agents merge with `scripts/pr.sh merge` and watch the deploy themselves once CI passes.
- Never use claude.ai Artifacts or the Claude Docs connector. A mockup is a local HTML file in the gitignored `experimental/` folder.
- Human setup (prerequisites, `.env` files, local database): README "Development".
