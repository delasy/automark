---
name: resolve-todos
description: Finds and resolves every TODO or FIXME in tracked files, deciding ambiguous intent from the code and git history and recording each decision; never asks. Use for repository-wide marker cleanup.
allowed-tools: Read Write Edit Bash Glob Grep Agent
---

# Resolve TODOs

1. **Find.** `git grep -nE '(TODO|FIXME):'` (tracked files only). Group by file.
2. **Research** each marker: the surrounding code, callers, types, sibling tests, and `git log -L <line>,<line>:<file>` for when and why it was added.
3. **Decide.** Never ask. A marker that names a concrete change gets that change. Otherwise take the simplest reading the code and history support, at the scope `.claude/guidance/stage.md` allows for the `./scripts/stage.sh` line; a marker whose work would exceed about 100 lines becomes a one-line issue in the report and its comment is removed only if the report records it.
4. **Implement** each fix per the rule files for its area (`.claude/guidance/*-rule.md`, `ui-craft.md` for UI), deleting the resolved marker in the same change. Never add new markers.
5. **Verify once at the end** with `.claude/guidance/feature-pipeline.md` § Gates for every touched workspace and test file; fix the fallout. Long commands per its § Long commands.
6. **Report** each marker as `file:line — <fix>`, then `Decided: <marker> → <choice> — <why>` per judgment call, then anything deferred or still failing. The change stays uncommitted in this checkout.
