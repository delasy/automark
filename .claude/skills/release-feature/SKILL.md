---
name: release-feature
description: Writes the release for docs/{name}.md, a version bump past origin/main and one changelog entry, and verifies @huglead/shared; no feature pages or deploys. Run by ship-feature when the spec says Release yes, or standalone.
argument-hint: "{name}"
allowed-tools: Bash Agent
---

# Release Feature

`.claude/guidance/feature-pipeline.md` applies; `<C>` is its § Subagent contract.

1. `docs/{name}.md` missing → print `FAIL: no spec docs/{name}.md` and stop.
2. Spawn `implementer`: "Release run {name}: follow § Brief of `.claude/skills/release-feature/SKILL.md` exactly. Stage: <the ledger's `.stage`, or `./scripts/stage.sh`'s line>. <C>"
3. Print its first line. It is this skill's verdict; commit nothing (ship-feature commits the release).

## Brief

Input: `docs/{name}.md` and the branch's change (`git diff origin/main...HEAD` plus the working tree). When this brief and the repo disagree, the repo wins.

1. **Version.** `git fetch origin main`, then read `version` from `git show origin/main:package.json`. Releases stay on `0.x`: anything but a breaking or incompatible change → next patch (`0.1.9` → `0.1.10`), a breaking one → next minor with patch `0` (`0.1.10` → `0.2.0`); never `1.0.0` unless the user asks. Set it in the root `package.json` (the only versioned manifest; workspaces stay `0.0.0`) and, when `.factory/{name}/run.json` exists, `./scripts/state.sh {name} put .version <new>`. A rerun bumps from main's current version again and updates the entry below.
2. **Entry.** `packages/shared/src/changelog/{YYYY-MM-DD}-{name}.ts` (today, `date +%F`) exporting `<camelCaseName>Entry: ChangelogItem` (`import type { ChangelogItem } from "./index.js";`) with `id: "{name}"`, the new version, today's date, `title`, `description` and a `body` template literal. Register it in `index.ts` (import, and add it to `changelogItems`). An entry for `{name}` from an earlier attempt → update that file instead of adding one; another date already using id `{name}` → id `{name}-{YYYY-MM-DD}`.
3. **Budget**, hard limits; count the words before replying:
   - `title`: the capability's name, at most 6 words.
   - `description`: one plain sentence, at most 20 words, what the user can now do first. No markdown, no newline.
   - `body`: 50 to 120 words in blank-line-separated blocks: one opening sentence of at most 30 words (what the user can now do, and where), at most 5 bullets of one sentence each, and optionally one closing line for a limit or a step the user must take.
   - One theme. Leave out any part of the change `.claude/guidance/shared-rule.md` says not to release. No headers, nested lists, quoted UI or error strings, before-and-after narration, edge cases, fixes or migrations the user need not act on. Links only to routes `packages/shared/tests/changelog/index.test.ts` accepts.
4. **Verify.** `./dx.sh bun run turbo run type-check lint --filter=@huglead/shared`, then `./dx.sh bun run --cwd packages/shared vitest run tests/changelog`. Fix every failure.

Reply `OK: <version> — <title>` then `<entry path> (<body words> words)`, or `FAIL: <step>: <reason>`.
