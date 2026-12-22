# Performance Rules

Repo-specific rules only. The generic React/JS performance checklist is the reviewer's own knowledge plus React Doctor, not this file.

## Workers and api

- Worker bundle size (`apps/api`, `apps/state-worker`) is cold-start latency. Check what a new dependency adds to the bundle, and call a service with `fetch` instead of adding a transport-only SDK.
- Keep Durable Object wake-ups off a request's critical path: starting an idle object takes over a second. Read a D1 cache instead of calling one object per row, and send warm-up calls in the background without awaiting them.
- In `apps/web`, gate non-critical api calls on a page load behind `useAfterPageData` (`src/hooks/useAfterPageData.ts`): overlapping api requests land on cold isolates.

## Public pages

- Render public pages as Server Components by default; give `"use client"` only to the smallest interactive leaf.
- Keep the LCP element in the initial server HTML; never reveal it after hydration or start its animation at `opacity: 0` — entrance animations start partially visible.
- Keep decorative motion in a separate component boundary from LCP content so it can't delay first paint.
- Never let a session or cookie check force per-request rendering of a public page; render it statically or with ISR.
- Give every `next/image` accurate `sizes` and explicit dimensions; use per-use `quality`; reserve `priority` for genuine above-the-fold LCP candidates; never lazy-load the LCP image.
- Load only the font families and weights a route actually uses, declared in the deepest layout that uses them; keep metric-compatible fallbacks.
- Serve static assets with `Cache-Control: public, max-age=31536000, immutable`, renaming or versioning a file whenever its contents change; encode each JPEG once, with mozjpeg, at final quality.
- Isolate expensive libraries to the routes and interactions that need them; never import them statically into shared layouts or providers.
- Batch geometry reads before writes inside `requestAnimationFrame`; defer a component's first layout measurement until after first paint.
- Reserve explicit dimensions for late-mounting UI so it can't shift layout.
- Don't preload resources the first paint doesn't need.
- Don't apply `will-change` broadly or leave it active permanently.
