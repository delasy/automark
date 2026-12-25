# Stage

How much risk a change may carry depends on how many people use the product. Read the stage once per run with `./scripts/stage.sh` (a live user count from production D1 when Cloudflare credentials are exported, else the `Stage:` line in `CLAUDE.md`) and pass the line to every subagent.

| Stage         | Users | Stance                                                                    |
| ------------- | ----- | ------------------------------------------------------------------------- |
| `pre-launch`  | 0     | Speed first. Nothing to break but the build.                              |
| `early`       | 1-10  | Speed first; accept about 10% breakage outside the protected areas.       |
| `growing`     | 11-99 | Same trade as `early`, with data-preserving migrations and a smoke check. |
| `established` | 100+  | Correctness first: full coverage, staged rollout of risky changes.        |

## Protected areas

At every stage, auth and sessions, billing and Paddle webhooks, permissions (organization roles, invites, cross-organization access), data loss and security get full care: tests at the right layer, a blocker for any reviewer finding, and no merge on a known defect. Everything else is fixed forward below `established`.

## Policy

- **Tests.** `pre-launch`, `early`, `growing`: one test per new behavior at its cheapest layer (api integration for routes, unit for pure logic with real edge cases), no exhaustive edge tables; coverage thresholds still hold. Protected areas get the happy path plus each failure path. `established`: every Acceptance line and failure path.
- **E2E.** Below `established`: a Playwright flow only for a protected area or the feature's one main user journey, extending an existing spec. `established`: one flow per user-visible Acceptance line.
- **Review.** Below `established`: blockers and highs are fixed before merge; mediums and lows become PR follow-ups. `established`: mediums in protected areas are fixed too.
- **Migrations.** `pre-launch`: destructive changes (drop, rename, retype, reset) are fine in one PR and need no differential test. From `early` on: migrations preserve data, columns go expand then contract, and a data-moving migration gets a differential test (`backend-rule.md`).
- **Rollout.** Below `established`: ship behind no flag; merge and deploy as soon as CI passes. `established`: a risky change to a protected area ships dark (off by default) and is turned on in a follow-up.
- **Production failure.** Fix forward with a new PR. Revert (a revert PR of the merge commit) only when a protected area is broken in production, or at `established` when the fix is not obvious within one round.
