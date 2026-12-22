---
name: nextjs-pagespeed
description: Audits and optimizes apps/web for PageSpeed Insights and Core Web Vitals; use for LCP, INP, CLS, rendering, images, bundles, fonts, caching or hydration work.
allowed-tools: Read Bash Glob Grep Edit Write WebFetch Agent
---

# Next.js PageSpeed

Improve real-user performance without removing important design or functionality.

## Ground truth

- `apps/web` is Next.js App Router on Cloudflare Workers through OpenNext. Before any image, caching or rendering-mode advice, read `apps/web/open-next.config.ts` and `apps/web/wrangler.jsonc`: `next/image` optimization runs through the Workers images binding, static files are served by Workers assets, and the incremental-cache override decides whether ISR or `revalidate` works at all.
- Workers assets bypass `next.config.ts` `headers()`. Set asset caching where the file is served: Workers assets, or the CDN through Terraform in `packages/iac`.
- Read the matching doc under `apps/web/node_modules/next/dist/docs/` before recommending a Next option or API; it matches the installed version.
- Public surface: `apps/web/src/app/(public)/`, `(legal)/` and `(auth)/`.
- Read `.claude/guidance/performance-rule.md` and `frontend-rule.md`; a better score never justifies breaking them. Also: prefer server-rendered SVG or native HTML over a client chart or component library when interaction is unnecessary, and load analytics and consent scripts with a deferred `next/script` strategy gated on consent.

## Workflow

1. Establish the route, production URL (the `Production:` line in `CLAUDE.md`), mobile or desktop profile, current score and failing audits.
2. Separate PageSpeed lab data from field Core Web Vitals; one run is never conclusive.
3. Inspect the route before editing: Server and Client Component boundaries, the LCP element and its request chain, images, fonts, CSS, third-party scripts, hydration and main-thread work, layout-shift sources.
4. Make the smallest change that removes the measured bottleneck, by user impact: LCP, INP, CLS, then bytes and cache efficiency. UI changes follow `ui-craft.md`.
5. Verify: `./dx.sh bun run turbo run type-check lint build --filter=@automark/web`; a change to OpenNext config, caching or images also needs `./dx.sh bun run turbo run cf:build --filter=@automark/web`, the build that deploys.
6. Retest production with the same profile after it ships; compare medians across several runs.

## Guardrails

- Never claim a score without a PageSpeed result for the exact production URL and profile.
- Protect accessibility, SEO, visual fidelity and field Core Web Vitals over the lab score.
- Never set immutable caching on a mutable asset URL.
- Re-verify the production build and rendering after every Next or OpenNext upgrade.

## Report

Baseline (URL, profile, metrics, failing audits); root causes with evidence; changes by expected impact; files changed and trade-offs; build and lint results; before-and-after results, measured apart from estimates. The change stays uncommitted in this checkout.
