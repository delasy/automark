# Huglead

Huglead finds people who show buying intent in public and hands them to your own AI assistant. It runs entirely on Cloudflare:

- `apps/web`: Next.js on Workers through OpenNext. It serves the landing page, the assistant setup steps (`/connect`, and `/[organizationSlug]/connect` inside the app), auth screens, checkout (`/onboarding`), account settings and billing, organizations (switcher, general, members and invites, company profile, goals, targeting, signals and keywords, competitors), the changelog, and the terms, privacy and refund pages.
- `apps/api`: a Hono Worker with Better Auth (password, magic link, Google), an MCP server that AI assistants sign in to with OAuth (`https://mcp.huglead.com/mcp` in production, where that hostname serves nothing else, and `/mcp` on the api port locally), Prisma on D1, Paddle billing, Resend email, Turnstile, R2 for avatars and organization logos, and PostHog error tracking.
- `apps/state-worker`: a Worker that holds the Durable Objects.
- `packages/*`: shared code (`auth`, `db`, `emails`, `rpc`, `shared`, `ui`, configs) and `iac`, the Terraform for the Cloudflare account and the GitHub repo settings.

Bun workspaces and Turborepo tie it together. GitHub Actions runs CI on pull requests and deploys `main`.

## Prerequisites

- Docker Engine on Linux, or Docker Desktop 4.34 or later on macOS with **Settings → Resources → Network → Enable host networking** turned on. The dev container uses `network_mode: host`.
- `git` and `jq`.

Node, Bun, Terraform, actionlint, shellcheck and Playwright's Chromium come from the dev container, so you don't install them on the host.

## First-time setup

Create the env files, install, set up the local database and start everything:

```sh
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
./dx.sh bun install
./dx.sh bun run --cwd apps/web playwright install chromium
./dx.sh bun run turbo run build --filter=@huglead/db
./dx.sh bun run --cwd packages/db db:migrate:dev
./dx.sh bun run --cwd packages/db db:seed
./dx.sh bun run dev
```

The comments in each `.env.example` explain what each key does. To try billing, email or Google sign-in locally, fill in sandbox or test credentials. Each `./dx.sh` run appends any key a newer `.env.example` adds and never touches existing lines. `scripts/sync-env.sh` runs the same check by hand. Rerun `db:migrate:dev` after pulling new migrations.

Codex's default sign-in works only against production: chatgpt.com refuses the request the local api makes for Codex's client metadata.

The brand images show the logo drawn in `Logo.tsx` and `Wordmark.tsx` in `packages/ui/src/components/`: `apps/web/src/app/icon.svg` and `favicon.ico`, plus `packages/iac/assets/email/logo.png` and `packages/iac/assets/images/og.jpg`, which Terraform uploads to the CDN bucket. The CDN caches those two for good, so when you replace one, also change its `?v=` in `packages/emails/src/BaseEmailLayout.tsx` or `apps/web/src/lib/site-url.ts`. The share image repeats the landing page's heading.

## Ports

| Service                | Main checkout |
| ---------------------- | ------------- |
| web                    | 26440         |
| api Worker             | 27440         |
| state Worker           | 28440         |
| api inspector          | 29440         |
| state Worker inspector | 30440         |

`DEV_PORT_BASE` in `scripts/port-offset.sh` sets the web port, and the other services follow at +1000 to +4000. Each worktree adds its own offset of 100 to 999 to every port (1 to 99 for one outside this repo's folder). `./dx.sh printenv WEB_PORT API_PORT STATE_PORT` prints the current checkout's ports.

## Running commands: `./dx.sh`

`./dx.sh <command…>` runs a command inside this checkout's dev container, in your current directory. The first call builds the image from `Dockerfile.dev` and starts the container. The image is tagged with a hash of that file and shared by all checkouts.

```sh
./dx.sh bun run type-check
./dx.sh bun run lint
./dx.sh bun run --cwd apps/api test
./dx.sh bun run test:e2e
./dx.sh bun run --cwd apps/web test:e2e:browsers
./dx.sh terraform -chdir=packages/iac/environments/dev init -backend=false
```

- `test:e2e:browsers` runs the few flows tagged `@browsers` in Firefox and WebKit. CI runs Chromium only. Install the two browsers once with `./dx.sh bun run --cwd apps/web playwright install firefox webkit`.
- The container runs as your UID with host networking, and the repo is mounted at the same path as on the host. It exists for reproducibility and resource caps. It is not a sandbox.
- Each checkout gets its own Compose project: `huglead-main` for the main checkout and `huglead-<name>` for a worktree. The named volumes `huglead-bun-cache`, `huglead-pw-browsers` and `huglead-tf-plugin-cache` are shared between checkouts.
- `dx.sh` exports `WEB_PORT`, `API_PORT` and `STATE_PORT`, but it execs without a shell, so a `$VAR` in your arguments expands on the host. Pass literal values instead, for example `./dx.sh agent-browser open http://localhost:26440`.
- Only a short, non-secret list of host variables reaches the container. Forward others per call with `DX_FORWARD=NAME1,NAME2 ./dx.sh …`. The host's `~/.aws` is mounted read-only for Terraform's R2 state backend.
- `DX_NATIVE=1` runs the command on the host instead. That only works if the host has the container's toolchain installed.

## Worktrees

```sh
path=$(scripts/worktree.sh create my-task)
scripts/worktree.sh list
scripts/worktree.sh remove my-task
```

A worktree lives in `.worktrees/<name>` on branch `worktree-<name>`. It gets its own ports, dev container and `.wrangler/state` database, so `./dx.sh bun run dev` runs beside other checkouts. Creating one copies the `.env` files from the main checkout, installs dependencies, builds the packages, and migrates and seeds the database. `remove` refuses dirty or unmerged work unless you pass `--force`.

For a linked worktree that another tool created outside this repo's folder, run `scripts/worktree.sh adopt` inside it once. It gets the same setup, with a port offset of 1 to 99 kept in its gitignored `.env.ports`. Its container mounts that worktree and the shared `.git`, not the main checkout. `list`, `remove` and `gc` don't cover it: before deleting it, remove its container with `docker rm -f huglead-ext_<name>-dev-1` (`docker ps` shows the full name).

## CI and deploys

- Pull requests run `.github/workflows/ci.yml`: type-check, lint, the unit tests the diff affects, and Terraform validation. They also run `e2e.yml` (Playwright, sharded) when the PR carries the `e2e` label. CI skips draft PRs. `scripts/ci-scope.sh` decides from the diff whether unit tests, e2e and the deploy need to run.
- A push to `main` runs `main.yml`. Unless the push is docs- or tooling-only, it reuses or reruns CI and e2e, then:
  1. points the Worker bindings at the real D1 database and KV namespace;
  2. builds the Workers, and uploads the browser and api source maps to PostHog so error reports show the original code (a failed upload never stops the deploy);
  3. deploys the state Worker;
  4. applies D1 migrations;
  5. deploys the api Worker, then the web Worker, each tagged with the git SHA;
  6. smoke-tests the public hostnames.
- `security.yml` audits dependencies.

Wrangler owns the Worker scripts and their bindings (`apps/*/wrangler.jsonc`). Terraform owns the account resources and publishes the GitHub Actions variables and secrets the deploy reads.

## Production checklist

1. **Cloudflare.** Add `huglead.com` as a zone, and note the account ID and zone ID. Create an account API token for Terraform that can manage the resources in `packages/iac/environments/prod`.
2. **Terraform state.** Create an R2 bucket for state, `huglead-tfstate` by default, and an R2 API token for it. Put that token's S3 credentials in a profile in `~/.aws/credentials`, and set your account ID in the `endpoints` of `packages/iac/environments/{dev,prod}/backend.hcl`. Never add a bucket lock rule to the state bucket.
3. **Resend.** Verify `mail.huglead.com`, the sending domain in `packages/shared/src/constants/email.constant.ts`, and create an API key.
4. **Paddle.** Work in a Paddle sandbox account first. Create one product with one recurring price: 99 USD every month, no trial, quantity 1 to 1, no country overrides, and `custom_data.lookup_key` set to `organization_month`. Checkout answers 502 for any other price; see `apps/api/src/lib/payments/paddle-price-catalog.ts`. After a price change, keep the former price (100 USD) active while a subscription or an open checkout uses it: the api recognizes it but never sells it. Approve your domain, then create:
   - an API key;
   - a client-side token;
   - a notification destination for `https://api.huglead.com/api/webhooks/paddle`, whose secret you keep.

   Use the sandbox (`paddle_environment = "sandbox"`) only for a first test deploy, with the vendor keys left empty. It accepts Paddle's test cards and sign-ups are open from the first deploy, so anyone can get full access without paying. To go live:
   - repeat this step in the live Paddle account, and put its values and `paddle_environment = "production"` in `terraform.tfvars`;
   - apply and deploy again;
   - right after that deploy, before anyone has paid, run `DELETE FROM organization_subscription; DELETE FROM paddle_address;` once in the console of the `huglead` D1 database in the Cloudflare dashboard. Sandbox subscriptions would otherwise keep their access and block a real checkout.

5. **Google OAuth.** Create a web client with the redirect URI `https://api.huglead.com/api/auth/callback/google`. For local sign-in, also add `http://localhost:27440/api/auth/callback/google`.
6. **PostHog** (optional). Copy the project token. Leaving it empty keeps analytics and error tracking off. For readable stack traces, let the deploy upload source maps; it signs in with GitHub's OIDC token, so you store no key:
   - put your PostHog host and project ID in `posthog.json`;
   - in the PostHog project settings, under **Trusted workloads**, add a GitHub Actions workload for this repository with the deployment environment `production` and the scope `error_tracking:write`.
7. **Vendor keys** (optional). Create API keys for context.dev, SocialData, treg, OpenRouter and Apify. They go in `terraform.tfvars` as `context_dev_api_key`, `socialdata_api_key`, `treg_token`, `openrouter_api_key` and `apify_token`. A missing key only turns its source off. It never stops the Worker or a deploy. To add one later, apply and deploy again.
8. **GitHub.** Create an environment named `production` in the repository settings and limit its deployments to the `main` branch; the deploy job runs in it. Then create a token that can manage the repository's Actions variables and that environment's secrets.
9. **Apply.** Copy `packages/iac/environments/prod/terraform.tfvars.example` to `terraform.tfvars` and fill it in. The example's `paddle_environment` is `production`. For a first test deploy, set it to `sandbox` and leave the vendor keys empty (step 4). Then run:

   ```sh
   AWS_PROFILE=<profile> ./dx.sh bun run --cwd packages/iac plan:prod
   AWS_PROFILE=<profile> ./dx.sh bun run --cwd packages/iac apply:prod
   ```

   `dx.sh` forwards `AWS_PROFILE` itself, so you don't need `DX_FORWARD` here. `terraform.tfvars`, state and plan files hold secrets. They are gitignored, so never commit or share them. The apply creates the following:
   - D1, KV, the public R2 bucket and its CDN domain;
   - the `huglead-jobs` queue and its dead-letter queue, `huglead-jobs-dlq`;
   - Turnstile;
   - the Worker custom domains, the zone TLS settings (HTTPS only) and the CDN response headers;
   - the DMARC records (`packages/iac/modules/dmarc`). The MX, SPF, DKIM and MTA-STS records of the mail providers are managed outside Terraform;
   - a scoped deploy token;
   - every Actions variable and secret listed below.

   The dev environment (`plan:dev`, `apply:dev`, then `output:dev`) creates the dev bucket, Turnstile widget, D1, KV and queues, and prints the `.env` lines for the bucket and the widget.

10. **Deploy.** Merge to `main`, or run the `Deploy` workflow by hand.

    The custom domains for the web and api Workers need those Workers to exist, so the first apply may stop at `module.worker_domains`. The rest of the apply still goes through. In that case, deploy once: the deploy creates the Workers, then fails its smoke test because the hostnames don't answer yet. Run `apply:prod` again to attach the domains, then deploy again to see the smoke test pass.

Prod Terraform publishes these GitHub Actions entries, and you don't set any of them by hand.

**Secrets**, in the `production` environment:

- `CLOUDFLARE_API_TOKEN`: the deploy token.
- `WORKER_SECRETS_JSON`: the api Worker's secrets, which the deploy passes to `wrangler deploy --secrets-file`. They are `APIFY_TOKEN`, `BETTER_AUTH_SECRET`, `CONTEXT_DEV_API_KEY`, `GOOGLE_OAUTH_CLIENT_SECRET`, `OPENROUTER_API_KEY`, `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`, `R2_PUBLIC_ACCESS_KEY_ID`, `R2_PUBLIC_SECRET_ACCESS_KEY`, `RESEND_API_KEY`, `SOCIALDATA_API_KEY`, `TREG_TOKEN`, `TURNSTILE_SECRET_KEY` and `WEBHOOK_SECRET`. Terraform generates `BETTER_AUTH_SECRET` and `WEBHOOK_SECRET`. An optional key you left empty is published as an empty string.

**Variables:**

- Cloudflare IDs: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_D1_DATABASE_ID`, `CLOUDFLARE_KV_CACHE_ID`.
- Web build variables: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_CDN_URL`, `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN`, `NEXT_PUBLIC_PADDLE_ENVIRONMENT`, `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_R2_ACCOUNT_ID`, `NEXT_PUBLIC_R2_BUCKETS`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.
- api Worker variables: `WORKER_VAR_APP_URL`, `WORKER_VAR_BASE_URL`, `WORKER_VAR_BETTER_AUTH_URL`, `WORKER_VAR_CDN_URL`, `WORKER_VAR_COOKIE_DOMAIN`, `WORKER_VAR_CORS_ORIGIN`, `WORKER_VAR_E2E`, `WORKER_VAR_GOOGLE_OAUTH_CLIENT_ID`, `WORKER_VAR_MCP_BASE_URL`, `WORKER_VAR_NODE_ENV`, `WORKER_VAR_PADDLE_ENVIRONMENT`, `WORKER_VAR_PADDLE_TEAM_PLAN_PRODUCT_ID`, `WORKER_VAR_R2_ACCOUNT_ID`, `WORKER_VAR_R2_PUBLIC_BUCKET`. `WORKER_VAR_POSTHOG_KEY` is published only when a PostHog token is set.

## Removing a person

The privacy page promises to delete what Huglead stored about someone who writes to privacy@huglead.com with a link to their profile. `person:remove` does that for one LinkedIn, X or Reddit profile. It deletes their leads in every organization, with messages and history, their posts and their person record. It also puts a one-way fingerprint of the link on the removed list, so nothing is stored under that link again.

LinkedIn gives one person two links: their public name and their member ID. When a stored post shows both, the script removes them together. If a second link of a removed person turns up later beside the first, it is removed too. Every morning a job repeats the removals of the last 7 days, in case one was cut short.

Build the database package first, and again after pulling changes:

```sh
./dx.sh bun run turbo run build --filter=@huglead/db
```

**Rehearse on the local database.** Run the script without any Cloudflare variables, and use an invented person:

```sh
./dx.sh bun run --cwd apps/api person:remove
```

**Run it against production.** The two IDs are the GitHub Actions variables `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_D1_DATABASE_ID`. The script reads the second one as `CLOUDFLARE_DATABASE_ID`. The token is a Cloudflare API token that can edit that database. `read -rs` takes it without showing it or leaving it in your shell history:

```sh
export CLOUDFLARE_ACCOUNT_ID=<account id>
export CLOUDFLARE_DATABASE_ID=<database id>
read -rs CLOUDFLARE_D1_TOKEN
```

Paste the token, press Enter, then run:

```sh
export CLOUDFLARE_D1_TOKEN
DX_FORWARD=CLOUDFLARE_ACCOUNT_ID,CLOUDFLARE_DATABASE_ID,CLOUDFLARE_D1_TOKEN ./dx.sh bun run --cwd apps/api person:remove
unset CLOUDFLARE_ACCOUNT_ID CLOUDFLARE_DATABASE_ID CLOUDFLARE_D1_TOKEN
```

The script first says which database it uses: `production` with its ID, or `local`. It then asks for the profile link and the person's name, and shows what is stored. Nothing changes until you answer `y`.

- Paste the link when the script asks for it. It refuses a link given as an argument, because arguments stay in your shell history.
- It asks you to confirm a LinkedIn link that has unusual characters and nothing stored under it. Answer `y` only if it is exactly the link the person sent.
- It shows the other links it knows to be the same person's and removes them too. It also lists links that only share the name, and never deletes those itself. Check each one, and run the script again for each that is the same person.
- If a run fails, run it again for the same link. Repeating a removal is safe.
- Never paste the output into a pull request, an issue or a log. It names a person.
- After restoring the database to an earlier point, run every removal made since that point again. A restore brings the deleted data back and drops the newer fingerprints.

The script doesn't find mentions of the person inside other people's posts, and it can't recall emails that were already sent.

## Working with agents

`CLAUDE.md` is the entry point for coding agents. It covers the commands, where things live and the workflow. The rules each change must follow are in `.claude/guidance/*-rule.md`. The skills in `.claude/skills/` cover planning, building, reviewing and shipping a feature from a worktree to a merged PR.

## Getting help

- **Your account, billing or using Huglead:** email support@huglead.com.
- **A bug or an idea:** [open an issue](https://github.com/huglead/huglead/issues/new/choose). Issues are public, so leave out personal data and secrets.
- **A security problem:** report it privately, as the [security policy](.github/SECURITY.md) describes.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). You need to accept the contributor license agreement before a pull request can be merged.

## License

Copyright (C) 2026 Aaron Delasy

Huglead's source code is available under the [GNU Affero General Public License, version 3 only](LICENSE) (`AGPL-3.0-only`). If you run a modified version as a network service, you must offer its users the modified source code.

The license does not cover the Huglead name and logo. You may say that your version is based on Huglead, but give it its own name and logo. The landing page's photos have [their own licenses](apps/web/src/components/landing/photos/README.md).
