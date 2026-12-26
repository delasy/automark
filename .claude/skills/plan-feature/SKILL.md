---
name: plan-feature
description: Researches the codebase and writes docs/{name}.md (with part files when the work is large) for a feature or bug, deciding every ambiguity itself and recording it under Decisions; never asks and never builds. Run by start-feature or standalone.
argument-hint: "{name} | <idea or bug report>"
allowed-tools: Bash Read Write Agent
---

# Plan Feature

Turn `.factory/{name}/input.md` into a spec a builder can finish without asking anything. `.claude/guidance/feature-pipeline.md` applies; `<Subagent contract>` is its § Subagent contract.

## 1. Input

- The argument is a slug with `.factory/{name}/input.md` → that run.
- Otherwise it is an idea: `./scripts/free-slug.sh <2 to 4 words>` gives `{name}`; `mkdir -p .factory/{name}` and write the argument verbatim to `.factory/{name}/input.md`.
- The stage line is `./scripts/state.sh {name} get .stage` when a ledger exists, else `./scripts/stage.sh`'s.

## 2. Research and write

Spawn one `general-purpose` subagent: "Read `.factory/{name}/input.md` and `.claude/skills/plan-feature/SKILL.md` § Spec, then research the codebase (the routes, models, pages, components and tests the change touches, and the closest existing feature to copy) and write `docs/{name}.md`, plus `docs/{name}/NN-<slug>.md` per part when § Parts says to split. Stage: <stage line>. For a bug, find the suspected root cause with file:line evidence. Decide every ambiguity yourself, the simplest choice that serves the user at this stage, and record it under `## Decisions`. Reply `OK: <kind>, <n> parts, <a> Acceptance lines, <d> decisions` then one line per `needs input:` decision, or `FAIL: <why no spec is possible>`. <Subagent contract>"

`FAIL:` → re-spawn once with the line; still `FAIL:` → reply it. A `needs input:` line the spec could not plan around stops the run: reply `FAIL: needs input — <what>`. Otherwise reply the subagent's `OK:` line with `docs/{name}.md`.

## Spec

```md
Kind: feature | bug
Release: yes | no — <one-line reason>

# <What the user gets, in plain words>

<Prose: the goal, the behavior in the order a user meets it, the data read and written, limits, edge cases and error states. Name real routes, models, fields and components.>

## Screens

### <route, dialog or drawer>

- **Focal object:** <the one thing the screen is about>
- **Word budget:** <most words of interface copy>
- **Primary action:** <one, or none>
- **Cut:** <what is left out, and why>

## Out of scope

- <what this deliberately does not do>

## Decisions

- <ambiguity> → <choice> — <why>

## Acceptance

- [ ] <one observable outcome per line: what a user does and then sees, failure paths included>
- [ ] Invariant: <a property true for every input, only where one exists>

## Parts

1. `docs/{name}/01-<slug>.md` — <what it delivers>
```

- `Release: yes` when `.claude/guidance/shared-rule.md` says to release the change, even a purely visual one in the app; `no` for a landing page change, bug fix, refactor, infra, tooling or anything internal.
- `## Screens` only for a feature that adds or changes UI, one block per screen, held to `.claude/guidance/ui-craft.md`.
- A bug replaces the prose with **Symptom**, **Repro** (numbered steps), **Expected**, **Actual**, **Evidence** (verbatim from the input) and **Root cause** (suspected `file:line` and mechanism), keeps `Acceptance` (the fixed behavior plus a regression line), and has no Screens or Parts.
- Ground every name in the code. No implementation plan or file-by-file instructions.
- Size the scope to the stage: below `established`, build the smallest version that delivers the user's goal and list the rest under Out of scope.
- `needs input:` only for what no agent can provide (a paid account, a secret, a legal or pricing call with no safe default); write it as a decision line, `needs input: <what> — planned around by <how>`, or `— blocks the feature` when nothing can be built without it.

## Parts

Split when the change likely exceeds 15 files or 600 changed lines, into at most 6 parts; larger work shrinks to fit and lists the rest under Out of scope. Each part is a vertical slice (schema to UI for one capability) that leaves the app working, every gate green, and builds on the parts before it. The parent keeps the overall intent, the whole Acceptance list and `## Parts`; each part file is:

```md
# <NN. What this part delivers>

Depends on: <earlier part paths, or none>

<This part's scope, as concrete as a whole spec.>

## Screens

<the blocks of the screens this part builds, or omit>

## Acceptance

- [ ] <the parent's lines this part delivers>
```

Every parent Acceptance line belongs to exactly one part, and `docs/{name}/` holds exactly the files `## Parts` lists.
