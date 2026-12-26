# E2E fixtures

Multi-user Playwright fixtures for web e2e specs, signed in through Better Auth. The harness exists: extend it, never re-bootstrap it.

## Harness

- `apps/web/tests/fixtures.ts`: picks a pool user per worker (`testInfo.parallelIndex % TEST_USERS.length`) and its storage state; provides `testUser`, and a `signsOut` option (default `false`) whose teardown re-signs-in, so the restore happens even when the test fails part-way.
- `apps/web/tests/auth.setup.ts`: signs up and signs in the pool users the run drives, sending an `Origin` header to pass Better Auth's CSRF check.
- `packages/shared/src/constants/e2e.constant.ts`: `e2e.TEST_USERS` and the other e2e constants (user records from `@huglead/db/constants`), plus `authStorageStatePath(idx)`.
- `apps/web/playwright.config.ts`: the worker count and the web-server stack it boots (state Worker, api with `E2E=true`, then `next start`). Read it for current numbers.
- `test:e2e:browsers` in `apps/web/package.json`: runs the tests tagged `@browsers` in Firefox and WebKit, never in CI. Keep the tag to a few flows; one can't grant clipboard permissions (Chromium only) or sign in through the page (WebKit drops the local `Domain=localhost` session cookie).
- The web ESLint config allows Playwright's `({}, use)` pattern in `tests/**`; never add `eslint-disable`.

## Spec patterns

- Authenticated specs use the default `test` from fixtures; flow specs wrap each user step in `test.step("<what the user does>")`.
- State comes from real seams (the api's E2E routes, `apps/api/src/routes/*-e2e*.route.ts`, or a second account), never `route.fulfill`, `routeWebSocket` or a faked event standing in for our own api.
- Guest specs call `await context.clearCookies()` in `beforeEach`. Mutating specs reset state via the API in `beforeEach`.
- Sign-out specs declare `test.use({ signsOut: true })` on a describe holding only the sign-out test.
- The signup spec uses a unique email per run (`Date.now()` + `parallelIndex` + random suffix).
- A spec that needs a second account (cross-account leakage, invites) signs up a throwaway account from a template constant such as `CROSS_ACCOUNT_TEST_USER` in `@huglead/db/constants`; never drive another pool user, which another worker is signed in as.
- Api routes, status codes included, get api integration tests, not e2e specs.
- `getByRole({ name })` matches substrings; pass `exact: true` when the name could be contained in another element's.

## Anti-patterns

- Locating by CSS class instead of role, name, label or `name=` attribute.
- A support helper that retries a product error (a 5xx, a dropped send) instead of failing on it.
- `fill()` straight after navigation without first asserting the field's initial state: it races hydration.
- Calling a failure environmental because it passes in isolation: load exposes mis-sized waits and races.
- Two same-document hash navigations back to back (`motion-safe:scroll-smooth` makes the second lose); go to `about:blank` between deep links.

Local config is `retries: 0`, so a pass is a first-try pass. A CI pass that needed a retry is a flake: fix it or delete it per `shared-rule.md`.
