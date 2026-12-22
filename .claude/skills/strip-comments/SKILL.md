---
name: strip-comments
description: Removes every comment except the kinds its What survives section lists from TypeScript, JavaScript, JSON(C), YAML, CSS, Terraform, Prisma (`.prisma`), shell, Python and Dockerfile files, verifying each file is otherwise unchanged; use for a comment sweep. --run {name} strips one factory run's change, ship-feature's strip phase.
allowed-tools: Read Edit Bash Glob Grep
---

# Strip Comments

Delete comments without changing a single token, value, document or command.

`scripts/strip-comments.ts` (root script `strip-comments`, one module per language in `scripts/strip-comments/`) parses every file. Never hand-roll `sed`, `grep` or a regex for this.

## Scope

- **In**: tracked `.ts`/`.tsx`/`.mts`/`.cts`, `.js`/`.mjs`/`.cjs`, `.yml`/`.yaml`, `.css`, `.tf`, `.tfvars` (and `.tfvars.example`), `.jsonc`, `.json`, `.prisma`, `.sh`, `.py` and `Dockerfile`/`Dockerfile.*`, anywhere in the repo; inside `.claude/`, only the `.sh` files under `.claude/hooks/`.
- **Always out**: `docs/`, the rest of `.claude/`, lock files (`*-lock.json`, `*-lock.yaml`), generated files (an `AUTO-GENERATED` banner on the first line; counted as skipped), and every other type: shell scripts without `.sh`, `.hcl`, Markdown.
- `--scope <dir>` (repeatable) narrows discovery; explicit file paths replace it. Ignore files (`.gitignore`, `.dockerignore`, …) are handled only when named, and only when the user asks.

## What survives

Every module keeps a comment that starts with `AUTO-GENERATED`. Beyond that, each keeps only these (patterns in the named module, `DIRECTIVE` and the checks beside it):

- **TS, JS, JSON(C)** (`typescript.ts`): `DIRECTIVE` matches, `/*!` and `//!` legal comments, a fall-through comment right before the next `case` or `default:`, any comment inside an otherwise empty non-function block or `switch`, and a one-word `/* glsl */`-style tag right before a template literal.
- **YAML** (`yaml.ts`): a first-line shebang, `DIRECTIVE` matches, and a note starting with a digit, `v` and a digit, or `tag=` after a `uses:` pinned to a full commit SHA.
- **CSS** (`css.ts`): `DIRECTIVE` matches, `/*!` legal comments included.
- **Terraform** (`terraform.ts`): `DIRECTIVE` matches.
- **Shell** (`shell.ts`): a first-line shebang and `# shellcheck` directives.
- **Python** (`python.ts`): a first-line shebang, a `coding:` or `coding=` declaration on line 1 or 2, and a `DIRECTIVE` match (`# noqa`, `# type:`, `# pragma`, `# fmt:`, `# pylint:` and kin).
- **Dockerfile** (`dockerfile.ts`): the leading `# syntax=`, `# escape=` and `# check=` parser directives.
- **Prisma, ignore files**: nothing else.

Strings (docstrings and f-strings included), CSS `url(…)` bodies, heredoc bodies and Dockerfile instruction lines are never comments. Everything else goes, `# reason:` and "keep in sync" notes included; that is the user's call. A tool the repo adds whose comments change what it does gets its pattern in its module.

## Checks

Every file is checked before anything is written: its token stream (TS, JS, JSON, CSS, Terraform, Prisma, shell, Python with its indentation, Dockerfile) or parsed value (JSON, YAML) must match the original, and shell must still pass `bash -n`. A file that fails is left untouched under `FAILURES`, and the run exits 1. `--apply` then formats only the stripped files: `bun fmt` for TS, JS, JSON, YAML and CSS, `terraform fmt` for Terraform; the rest aren't reformatted.

## Sweep

1. **Dry run** from the repo root: `./dx.sh bun run strip-comments`. It writes nothing and prints `<count>\t<file>` per file, a summary with per-type counts and the kept tally, any `FAILURES`, and last `OK: would strip <C> comments from <F> of <S> files` or `FAIL: <reason>`.
2. **Read the output**: the kept tally and every failure.
3. **Apply**: `./dx.sh bun run strip-comments --apply` (flags pass straight through, no `--`).
4. **Verify**, fixing fallout before reporting:
   ```bash
   ./dx.sh bun run type-check && ./dx.sh bun run lint && ./dx.sh bun run format:check && ./dx.sh bun run build && ./dx.sh bun run test
   ```
5. **Report** files touched, comments removed, what was kept and why, and every restructure from step 4, called out explicitly: it is the one place this skill changes behaviour-bearing code.

## Pipeline mode

`./dx.sh bun run strip-comments --run {name} --apply` is ship-feature's `strip` phase, run by the orchestrator (ship-feature § 2); the commit hook then checks the result, and the implementer fixes any fallout from its log.

- **Scope**: the files the run changed against `git merge-base origin/main HEAD` (committed, uncommitted and untracked; deletions out), filtered as § Scope. Whole files: a touched file loses its older comments too.
- **Refusal**: while a changed file holds a `// #debug-agent-start` line it prints `FAIL:` and touches nothing; `./scripts/strip-debug.sh` removes that instrumentation.
- **Report**: `.factory/{name}/strip-comments.md`, with the counts per type, the kept tally, the files and the failures.
- **Result**: its last line is `OK: stripped <C> comments from <F> of <S> files — report: <path>` or `FAIL: <reason> — report: <path>`. Without `--apply` it is a dry run that says `would strip`.

## Rules

- **Dry run before a sweep's `--apply`**; the summary is how you catch a bad scope.
- **Trust the checks.** Investigate a failure; never hand-edit a file to force it through.
- **Fix fallout by restructuring**; never restore a comment or add `eslint-disable`. A gate that fails because a tool read a removed comment means a pattern is missing: report it so the module gets one.
- **Comment-only diff.** Apart from those restructures and the formatting of touched files, the diff is pure deletions; explain any insertion.
