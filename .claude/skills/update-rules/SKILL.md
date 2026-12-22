---
name: update-rules
description: Adds or merges one concise correction in the appropriate .claude/guidance/*-rule.md; use for project-rule updates and write immediately without preview.
allowed-tools: Read Edit Write Glob
---

# Update Rules

Persist one concise rule into a `.claude/guidance/*-rule.md` so future runs avoid the same mistake.

1. **Read every rule file.** Glob `.claude/guidance/*-rule.md` and Read each; the file name is its scope.
2. **Classify** the prompt to exactly one file. Cross-cutting or unclear → `shared-rule.md`.
3. **Distill** to one imperative sentence of at most 25 words. No examples, rationale or hedging.
4. **Merge or append.** A bullet on the same topic exists → edit it in place so one line covers both cases, keeping every fact the old bullet had. Otherwise append `- <rule>` to the file's flat list under its single `# <Category> Rules` header.
5. **Write immediately**, no preview or confirmation.
6. **Report** one line: `Added to <file>: <bullet>` or `Merged in <file>: <new> (was: <old>)`.
