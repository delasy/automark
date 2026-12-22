---
name: design-experiment
description: Generates standalone HTML UI mockups in the gitignored experimental/ folder using the project's design tokens, deciding the brief itself without questions; use to explore a design direction before start-feature, never for app code or authenticated flows.
allowed-tools: Bash Agent
---

# Design Experiment

Throwaway HTML mockups that settle a design direction before real code, in the gitignored `experimental/` at the checkout root. You orchestrate: subagents read code and write the mockups; you act on their first lines. End every brief with: "Reply `OK: <one line>` plus paths, or `FAIL: <reason>`."

## Flow

1. **Ground.** Spawn `Explore`: read `.claude/guidance/ui-craft.md` and map the target surface (the page today, the shared chrome, the `@theme` tokens and dark overrides in `apps/web/src/app/globals.css`, and the data model and hooks behind the page with real field names). Summary under 300 words.
2. **Decide the brief.** Never ask. From the prompt and the grounding, settle the page's primary job, its content modules, the chrome to keep and the axis the variants vary on (layout, visual treatment or emphasis), picking the simplest reading; print it in at most 5 lines under `Decisions:`.
3. **Reference variant.** Spawn `general-purpose` with the grounding, the brief and § Harness to build `experimental/v1-<angle>.html`: the chrome (nav, sidebar, dialogs and their `<script>`) plus the v1 content.
4. **Fan out.** One `general-purpose` per remaining variant, all in one message (5 in total unless the prompt names a number). Each reads v1, reuses its `<head>`, chrome and `<script>` verbatim, and redesigns only `<main>` per its own distinct brief, on one shared fictional data set with real field names.
5. **Verify.** Spawn `general-purpose` to confirm the chrome blocks are byte-identical across variants with `diff`, tags are balanced and the CDN resolves (`curl -I`), and to write `experimental/index.html` as a gallery. Print the absolute paths.
6. **Iterate and hand off.** Route feedback to a subagent that edits the chosen variant and keeps the chrome identical. When the user settles on one, print `Run /start-feature <settled direction, in one paragraph>`. Never plan or build the feature here.

## Harness

Each variant is one standalone HTML file with no build step:

- **Tailwind CDN** for the `tailwindcss` major in `apps/web/package.json`; for v4 `<script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>`.
- **Fonts**: globals.css's `--font-*` point at Next.js font variables that don't exist standalone, so load the same families and weights from Google Fonts (find them in `apps/web/src/app/layout.tsx`).
- **Tokens** in `<style type="text/tailwindcss">`, copying globals.css's `@custom-variant dark`, `@theme` values and `prefers-color-scheme` dark overrides verbatim, with `--font-*` naming the literal families. Then `<html lang="en">` and `<body class="h-full bg-bg text-fg">`. Dark follows the system; no toggle.

## Rules

- Everything stays in `experimental/`: standalone, not wired to the api, never behind auth. Never touch app code.
- Only the theme's tokens, no invented colors; craft per `ui-craft.md`.
- Variants are genuinely distinct, each still on-brand.
