---
name: react-doctor
description: Use when finishing React work, before committing React code, or when the user types `/doctor` or asks to scan, triage or clean up React diagnostics. Covers lint, accessibility, bundle size and architecture, with a regression check and a full local-triage workflow that fetches the canonical playbook.
---

# React Doctor

Scans React code for security, performance, correctness and architecture issues and outputs a 0-100 health score. Run it through the dev container from the checkout root; UI fixes follow `.claude/guidance/ui-craft.md`.

## After React changes

`./dx.sh bun run react-doctor --verbose --scope changed --include-untracked`, and check the score did not regress; fix regressions before committing.

## General cleanup

`./dx.sh bun run react-doctor --verbose` (the default `--scope full`). Fix by severity, errors first.

## /doctor: full local triage

When the user types `/doctor` or asks for a full triage pass, fetch the canonical playbook and follow every step:

```bash
curl --fail --silent --show-error --header 'Cache-Control: no-cache' https://www.react.doctor/prompts/react-doctor-agent.md
```

It is a scan, filter, triage, fix and validate loop that edits the working tree (never commits or opens PRs), paired with the per-rule prompts at `https://www.react.doctor/prompts/rules/<plugin>/<rule>.md`. Run every `react-doctor` command it names as `./dx.sh bun run react-doctor …`.

## Configuring or explaining rules

When the user wants to understand, disable or tune a rule rather than fix code, follow [references/explain.md](references/explain.md).

## Flags

| Flag                  | Purpose                                                           |
| --------------------- | ----------------------------------------------------------------- |
| `--verbose`           | Affected files and line numbers per rule                          |
| `--scope changed`     | Only issues introduced against the base branch                    |
| `--scope lines`       | Only issues on changed lines                                      |
| `--include-untracked` | Also scan ordinary untracked files, with any `--scope` but `full` |
| `--score`             | Only the numeric score                                            |
| `--json`              | Machine-readable output (`--json-out <path>` writes it)           |
