---
name: mint-login-link
description: Mints a single-use local dev login URL with a verified account; use for testing authenticated flows, never when authentication or onboarding itself is under test.
allowed-tools: Bash
---

# Mint Login Link

One command, one signed-in account, no signup or onboarding.

```bash
./dx.sh bun run --cwd packages/db db:mint-login-link {email}
```

It prints the email, password, organization slug, link and expiry. Opening the link (agent-browser or curl) sets the session cookie. `packages/db/scripts/mint-login-link.ts` is authoritative for what it creates.

## Rules

- **Fresh email per run**: `qa-{purpose}-{suffix}@example.com`. Never the seeded `e2e-user-N@example.com` pool; the Playwright fixtures own it.
- **Single use**: the first open burns the link. Keep that session, or sign in with the printed password through the normal form. For a new browser profile, mint again; the same email refreshes the account.
- **Never for auth or onboarding tests.** When signup, sign-in, magic link, verification or onboarding is under test, walk the real flow.
- It reads this checkout's `apps/api/.env`, so the link targets this checkout. The api and state Workers must both run (`./dx.sh bun run dev`); the api alone answers 429 on `/api/auth/*`.
- Dev only. Never wire it into app code, tests or CI.
