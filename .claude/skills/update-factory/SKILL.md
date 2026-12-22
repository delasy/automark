---
name: update-factory
description: Changes the factory itself (the plan-to-ship pipeline, skills, subagents, guidance, hooks, CLAUDE.md and factory scripts) in its own worktree, checks the result for consistency, and ships it through ship-feature. Single rule tweaks go to update-rules.
argument-hint: "<what to change in the factory>"
allowed-tools: Bash Write Skill Agent EnterWorktree ExitWorktree Monitor
---

# Update Factory

Apply the requested change to the factory (`.claude/skills/`, `.claude/agents/`, `.claude/guidance/`, `.claude/hooks/`, `CLAUDE.md`, the factory scripts in `scripts/`) and ship it. You orchestrate per `.claude/guidance/feature-pipeline.md`; `<C>` is its § Subagent contract. Never ask: settle every open call yourself and list it under the spec's Decisions.

## Steps

1. **Worktree.** `{name}` is `./scripts/free-slug.sh factory <2 to 3 words>`. `mkdir -p .factory/{name}/logs`, `./scripts/worktree.sh create {name} >.factory/{name}/logs/worktree-create.log 2>&1` with Bash `run_in_background`, EnterWorktree with `path` `<main root>/.worktrees/{name}`. Then `./scripts/state.sh {name} init chore "<request, first line>"`, `./scripts/stage.sh` → `./scripts/state.sh {name} put .stage "<its line>"`, `./scripts/state.sh {name} phase setup ok "worktree-{name}"`, and write the request verbatim to `.factory/{name}/input.md`.
2. **Map.** Spawn `general-purpose`: "Find every factory file the request touches with `grep -rlE '<skill, agent, guidance and script names, flags, phrases>' CLAUDE.md .claude scripts`, never from a list in the docs. Write `.factory/{name}/map.md`: file, why, and the cross-cutting calls (renames, moves, deletions, contracts, flags, paths) the change needs, each decided. Reply `OK: <f> files, <d> calls`. <C>"
3. **Spec.** Write `docs/{name}.md`: `Kind: chore`, `Release: no — factory`, a title, the request, `## Decisions` (the map's calls), `## Acceptance` (one line per behavior the change must have). `phase plan ok`.
4. **Edit.** Split the mapped files into disjoint sets, one `general-purpose` editor each, all in one message, each given the spec, the map and its own files only: "Edit only <files>. Write each change as a terse rule in the file's voice, one imperative sentence per behavior, without rationale, history or examples; point to the file that owns a fact (`<file> § <section>`) instead of restating it; reword or replace a sentence before adding one. Shell scripts pass `./dx.sh shellcheck <files>` and `bash -n`. <C>"
5. **Check.** Spawn `reviewer`: "Review the factory change in `<diff path>` (from `./scripts/diff.sh {name} part-01`) against `docs/{name}.md`. Beyond your passes, check: no dangling reference to a skill, agent, guidance file or script; every subagent brief asks for an `OK:`/`FAIL:` first line and every caller parses it; flags, paths and `{name}` match between callers and callees; every SKILL.md and agent frontmatter parses and its `name` equals its directory or file name; no SKILL.md contains a `$` followed by a digit (Claude Code substitutes it); every script is executable and passes `bash -n`; nothing restates what another file owns. <C>". `FAIL:` → the owning editor fixes, then check again; at most 2 rounds, then stop per feature-pipeline.md § Bounds.
6. **Commit and ship.** `./scripts/commit-push.sh {name} "<subject per .claude/skills/commit-name/SKILL.md>"` (hook failure → the owning editor fixes from the log, at most 2 rounds), `./scripts/state.sh {name} part 01 <sha>`, `phase part-01 ok "<check line>"`, then Skill `ship-feature {name}`; it resumes at `strip` and prints the final reply.

## Settings

A change to `.claude/settings*.json`, `.mcp.json` or `~/.claude` is never applied (feature-pipeline.md § Never): put the exact JSON in the PR's `## Decisions` as a `needs input: apply to <file>: <json>` line and in the reply, for the user to apply.
