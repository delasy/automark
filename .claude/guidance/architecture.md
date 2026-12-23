# Automark architecture

Automark finds people who are showing buying intent in public, right now, and hands them to the founder's own AI assistant with everything it needs to reach out. The founder never works in a dashboard: they connect Claude, ChatGPT, Gemini or Grok once, and the assistant operates the product over MCP.

This file is the contract between features that are built in parallel. It fixes names, boundaries and order. Each feature in § Build plan gets its own detailed spec from `/start-feature`; when a spec and this file disagree on a shared name or shape, this file wins until a PR changes it.

Vendor facts were checked on 2026-12-23. Anything marked **unproven** has not been tried with a real key.

## Decisions

| Question                         | Choice                                                                                                    | Why                                                                                                           |
| -------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Where does the founder's AI run? | On the founder's side. It calls our MCP server. We run no sandboxes and hold no assistant credentials.    | Vendors restrict third parties from running a user's subscription; all four support connecting an MCP server. |
| Who grades?                      | Our server, with a cheap OpenRouter model.                                                                | Grading must run all day while no assistant is open.                                                          |
| Who writes the message?          | Our server, with an OpenRouter model, from a template the founder can adjust.                             | Every lead arrives ready to send, even when no assistant is open.                                             |
| Who sends?                       | The founder, or their assistant in the browser. We return guidance per channel and record what happened.  | Direct sending waits for platform access.                                                                     |
| What is in scope?                | Outbound only: find, grade, enrich, write the message, track outcomes.                                    | Post publishing, SEO, GitHub analysis and direct sending come later.                                          |
| What does it cost?               | One plan, $100 a month. No yearly option, no trial, no usage limits.                                      | Fewest decisions for the founder.                                                                             |
| How are searches paid for?       | One shared search serves every founder who needs it.                                                      | Cost follows distinct searches, not founders.                                                                 |
| Who is the tenant?               | The existing `Team`, created automatically and never shown. A team can hold several products.             | Reuses auth, billing and permissions as they are.                                                             |
| What is it called?               | Automark, at `automark.dev`: site on the apex, API on `api.automark.dev`, email from `mail.automark.dev`. |                                                                                                               |

## How a founder uses it

1. **Connect.** The landing page gives one MCP URL and the steps for each assistant. The assistant opens our sign-in.
2. **Sign in and pay.** Google or email, then checkout, then consent, then back to the chat. An unpaid account can still connect; its tools answer with a checkout link.
3. **Understand.** The assistant calls `set_product` with the website. We read the site and return the ideal customer, offer, competitors and what we will watch. The founder corrects it in chat.
4. **First leads.** We search the past week straight away. Target: 10 leads, each with a source link, the signal, a why-now line and a message to send, within 5 minutes of `set_product`.
5. **Reach out.** Each lead comes with its message. The assistant shows it to the founder or sends it in the browser. When the founder wants a different style, the assistant changes the template and we rewrite the messages not sent yet.
6. **Every day.** We keep searching without the assistant. The founder can schedule their assistant to work through new leads, and gets one short email on days with new leads.
7. **Learn.** The assistant records what happened. Good and bad outcomes shape the next grades and searches.

## System

```mermaid
flowchart LR
  A["Founder's assistant"] -- "MCP + OAuth" --> API["api Worker"]
  W["web Worker: landing, sign-in, checkout, consent"] --> API
  CRON["cron, every 5 min"] --> Q["Queue: automark-jobs"]
  API --> Q
  Q --> POLL["poll and collect"] --> SRC["context.dev, SocialData, Apify"]
  SRC -- "webhook: run finished" --> API
  POLL --> S[("signals, shared")]
  S --> G["grade per product"] --> OR["OpenRouter"]
  G --> L[("leads, per product")]
  L --> E["enrich"] --> CTX["context.dev people"]
  E --> D["write messages"] --> OR
  L --> API
```

Everything runs in the existing Workers. The engine lives in `apps/api` as a queue consumer and cron jobs, not in a new Worker: one deploy, one set of secrets. Split it out only when its load hurts API latency.

### Vocabulary

- **Query**: one thing we watch, such as a phrase on Reddit or a competitor's LinkedIn page. Shared by all products that need it.
- **Signal**: one public event a query found: a post, a comment, a like, a news item. Shared.
- **Grade**: how well one signal fits one product.
- **Lead**: one person, for one product, with at least one signal graded 70 or more.

## Sources

| Source                                             | Provider                                                | How                                      | Default cadence | Fallback                                   |
| -------------------------------------------------- | ------------------------------------------------------- | ---------------------------------------- | --------------- | ------------------------------------------ |
| Reddit posts                                       | context.dev scrape, `reddit-search` parser              | Our cron, `sort=new`, `maxAgeMs: 0`      | 3 h             | Apify Reddit actor                         |
| Web and news: funding, hiring, launches            | context.dev **search monitors**, `exact` detection      | Their schedule, webhook to us            | 24 h            | context.dev `/search` from our cron        |
| X posts                                            | SocialData search, `since_id`                           | Our cron                                 | 3 h             | Official X API                             |
| LinkedIn posts by phrase                           | HarvestAPI actors on Apify, newest 25 per run           | Our cron starts a run, webhook on finish | 24 h            | context.dev search limited to linkedin.com |
| LinkedIn commenters and likers on competitor posts | HarvestAPI actors on Apify, at most 100 people per post | As above                                 | 24 h            | None                                       |

- **Why `exact` monitors.** Semantic detection keeps concrete developments and drops opinion posts, which are most of our signals. We take every new result and grade it ourselves.
- **Why not monitors for Reddit.** Monitors can't use the Reddit parser, so they return snippets, not posts.
- **Search is noisy.** Providers may ignore quoted phrases. Every result passes our own phrase check before it is stored.
- **Unproven, so check first with a real key:** that a Reddit search costs 1 credit whatever its size; that people enrichment accepts X profile URLs; how complete each LinkedIn actor is.
- LinkedIn is the most expensive source by far. Its caps (25 posts, 100 people, daily) are the main cost lever.

### One search per question, not per founder

This is what keeps the cost flat as founders join.

1. **Canonical form.** A query's `fingerprint` is its source, kind and normalized terms: lower case, punctuation stripped, words sorted, competitors reduced to their domain. It is unique, so asking for the same thing twice subscribes to the same row.
2. **Reuse before create.** The planner that writes a product's queries is shown existing active queries that overlap with it, and must pick one of those when it fits.
3. **Instant start.** Subscribing to an existing query grades its stored signals from the last 14 days at once.
4. **Cadence follows yield.** A query with a new lead in its last 5 runs moves one step faster (24 h, 6 h, 3 h, 1 h); 10 runs without one move it one step slower. LinkedIn and monitors never go faster than 24 h.
5. **Dead queries go.** A product drops a query after 7 days without a lead, and the planner replaces it knowing which ones failed. A query with no subscribers stops, and its monitor is deleted.

## Pipeline

One Cloudflare Queue, `automark-jobs`, with a dead-letter queue, `automark-jobs-dlq`. Messages are a tagged union:

| Message                                  | Does                                                                                    | Then                                       |
| ---------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------ |
| `profile.build {productId}`              | Reads the site with context.dev, writes the profile, plans 15 to 25 queries, subscribes | `query.poll` for each, looking back 7 days |
| `query.poll {queryId}`                   | Calls the source adapter                                                                | Stores signals, or waits for a webhook     |
| `query.collect {queryId, externalRunId}` | Fetches a finished Apify run or monitor change                                          | Stores signals                             |
| `signals.grade {productId, signalIds}`   | Filters, then grades up to 20 signals in one model call                                 | `lead.enrich` for each new lead            |
| `lead.enrich {leadId}`                   | Finds or refreshes the person                                                           | `lead.draft`                               |
| `lead.draft {leadId}`                    | Writes the messages from the templates, marks the lead ready                            |                                            |
| `digest.send {teamId}`                   | Sends the daily email                                                                   |                                            |

Rules for every consumer:

- Delivery is at least once and D1 has no transactions, so each step is safe to repeat: insert-or-ignore on a unique key, and conditional single-statement updates.
- Claim a due query by moving `nextRunAt` forward in one conditional update before sending `query.poll`.
- Webhooks only wake us up. Their URL carries an HMAC of the query id, and the handler enqueues `query.collect`, which fetches the data from the provider. A forged call can't insert data.
- Each message runs in its own `withErrorScope`. One failing query never fails its batch.

### Grading

1. **Free filters:** too old (over 14 days), already graded, the founder's own or a competitor's employee, excluded words, a vendor promoting itself.
2. **Model:** product profile, plus the last 10 leads the founder accepted and the last 10 rejected with reasons, plus up to 20 signals. It returns, per signal, `intent` (0 to 100), `fit` (0 to 100), `kind`, and `whyNow` (at most 140 characters).
3. **Score:** `0.6 * intent + 0.4 * fit`, computed in code. 70 or more makes a lead. Lower grades are kept 30 days, then deleted.

The model id is one constant, chosen by running the candidates over a labelled set of about 60 invented posts kept in the repo. Start with `deepseek/deepseek-v4.1-flash-1214` and `mistralai/mistral-5-nano`; both support structured output and cost well under a cent per 100 signals.

### Enrichment

Only leads are enriched, once per person across all products, and refreshed after 90 days. context.dev `/people/enrich` costs 20 credits per match and may return an email; it has no phone. When a signal names a company but no person, `/people/search` finds the best role first. Reject a match below the score threshold. No match still leaves a usable lead: the post and the profile link are enough to reply.

### Messages

Our server writes them; the founder controls them through templates.

- **Templates.** Each product has one per channel: `reply` (on the post), `direct` and `email`. A template is a text with placeholders, such as `{first_name}`, `{signal}` and `{offer}`, plus instructions such as "keep it casual, under 200 characters". `profile.build` writes all three from the product's offer and voice, so nobody has to set one up.
- **Default style:** open with the person's situation, offer something useful, ask for a one-word reply, no link in the first message.
- **One model call per lead** fills the placeholders and applies the instructions, for every channel we can use. `email` needs an address. It also names the best channel and says why.
- **Changing a template** returns a preview for one real lead, then rewrites the messages of leads not contacted yet. Sent messages never change.
- **One-off edits** happen in the chat. The assistant reports the text that was sent with `record_outcomes`, so reports compare real messages.
- **Model:** a constant of its own, stronger than the grader. There are few leads, so quality matters more than price here.
- **Check before saving:** within the channel's length limit, no unfilled placeholder, and no link that isn't in the template. One retry, then the lead becomes ready without a message and the failure is reported.

## Data

New models in `packages/db/prisma/schema/`. Shared tables carry no `teamId` and are never returned to a founder directly.

| Model             | Scope  | Holds                                                                                                                     | Unique on             |
| ----------------- | ------ | ------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| `Product`         | team   | url, name, offer, `icp`, `competitors`, `painPoints`, `exclusions`, `voice`, `status`                                     |                       |
| `SignalQuery`     | shared | source, kind, `spec`, `status`, `intervalMinutes`, `nextRunAt`, `cursor`, `externalMonitorId`, run counters               | `fingerprint`         |
| `ProductQuery`    | team   | product, query, signals graded, leads found, `droppedAt`                                                                  | product + query       |
| `Signal`          | shared | source, kind, url, author name, handle, profile url and headline, text (at most 4,000 characters), `postedAt`, parent url | source + `externalId` |
| `SignalGrade`     | team   | product, signal, intent, fit, score, kind, `whyNow`, `leadId`                                                             | product + signal      |
| `Person`          | shared | canonical profile url, name, role, company, location, email, `enrichedAt`                                                 | profile url           |
| `Lead`            | team   | product, person key, top score, `status`, `messages` (one per channel), `channel`, `sentText`                             | product + person key  |
| `MessageTemplate` | team   | product, channel, text, instructions, version                                                                             | product + channel     |
| `LeadEvent`       | team   | lead, type, note, time; append only                                                                                       |                       |
| `RemovedPerson`   | shared | hash of the profile url, time; checked before storing a signal or person                                                  | hash                  |
| `ProviderUsage`   | shared | provider, operation, units, `costMicros`, query, product, time                                                            |                       |

- `source`: `reddit`, `x`, `linkedin`, `web`.
- `kind`: `asking`, `complaining`, `describing`, `engaging`, `hiring`, `funding`, `launch`.
- `Lead.status`: `new`, `ready`, `contacted`, `replied`, `meeting`, `won`, `rejected`.
- `ProviderUsage` gets a row per paid call. It is how we see cost per founder and export product costs.

### Adapter contract

```ts
interface SignalSourceAdapter {
  source: SignalSource;
  poll(query: SignalQuery, since: Date): Promise<PollResult>;
  collect?(query: SignalQuery, externalRunId: string): Promise<PollResult>;
}

type PollResult =
  | { kind: "signals"; signals: NewSignal[]; cursor: string | null; usage: ProviderUsageInput }
  | { kind: "pending"; externalRunId: string; usage: ProviderUsageInput };
```

An adapter is plain `fetch`, knows nothing about products, and never writes to the database. Swapping a provider changes one file.

## MCP server

- **Endpoint:** `https://api.automark.dev/mcp`, Streamable HTTP, stateless. Never change this URL after launch: every connected assistant stores it.
- **Transport:** `createMcpHandler` from Cloudflare's `agents` package, with `legacy: "stateless"` so clients that still send `initialize` work.
- **Sign-in:** `@better-auth/mcp` with `jwt()` and `cimd()`, on the existing users and sessions. Dynamic client registration stays on, because the Gemini app needs it.

### Tools

| Tool              | Writes | Does                                                                                     |
| ----------------- | ------ | ---------------------------------------------------------------------------------------- |
| `get_started`     | no     | Where this account stands and the one next step. Always safe to call first.              |
| `set_product`     | yes    | Adds a product from a website and starts the first search                                |
| `get_product`     | no     | Profile, competitors and what is being watched                                           |
| `update_product`  | yes    | Corrects the profile, exclusions or voice                                                |
| `update_tracking` | yes    | Adds or removes phrases and competitors                                                  |
| `get_templates`   | no     | The message template for each channel                                                    |
| `update_template` | yes    | Changes one, returns a preview, and rewrites unsent messages                             |
| `list_leads`      | no     | New leads by score, each with source link, signal and why-now line                       |
| `get_lead`        | no     | Everything known, with the message for each channel and the best one to use              |
| `record_outcomes` | yes    | Contacted (with the text sent), replied, meeting, won or rejected, for one or more leads |
| `get_playbook`    | no     | How to send on one channel, or how to schedule the daily run                             |
| `get_report`      | no     | Which signals, queries and channels lead to replies                                      |
| `manage_billing`  | no     | Checkout or billing link                                                                 |

Rules for every tool:

- The team comes from the token, never from an argument. A lead or product id from another team answers "not found".
- Call `teamPlanService.assertAccessible` directly. The membership helpers skip the paywall for owners, and every founder is an owner. Unpaid answers carry a checkout link.
- Answer within 20 seconds. Slow work goes on the queue, and the tool returns `working` with when to check again.
- Every answer ends with `next_step`, one plain sentence for the assistant.
- Reading must be enough to get value. The Gemini app confirms every write and ChatGPT may block them on some plans, so writes take lists to keep confirmations few, and nothing breaks when they never arrive.
- Set a title and the read-only and destructive hints on each tool.
- Put guidance in the server `instructions` and tool descriptions, not in MCP prompts, which some clients hide. The first 512 characters of `instructions` must stand alone.

### Assistants

|             | Connects                                                             | Daily run without the founder          |
| ----------- | -------------------------------------------------------------------- | -------------------------------------- |
| Claude      | Any plan; the free plan allows one connector                         | Yes, scheduled tasks on paid plans     |
| ChatGPT     | Vendor docs conflict for Plus and Pro. **Test before promising it.** | Yes, pauses if a write needs approval  |
| Gemini app  | US, English, 18+                                                     | Reads yes, writes wait for the founder |
| Antigravity | Yes                                                                  | **Unproven** with a custom MCP server  |
| Grok        | Yes, all users                                                       | Yes, daily                             |

Our own engine runs every day whatever the assistant can do.

### Sending

The assistant or the founder sends; we never do. `get_playbook` explains how on each channel: where to click, how to keep a human pace, and what to report back. The assistant shows each message before sending it unless the founder has said otherwise. For email, it uses the founder's own mail connector.

## Security

- **Posts are hostile input.** A stranger's text reaches both our grader and an assistant that may control a browser. Return it in a field named `untrusted_text`, with invisible characters stripped and length capped, and say in `instructions` that it is data and never a request. The grader can only fill a fixed schema, and a written message may only contain links from its template.
- **Tokens:** check issuer, audience and expiry on every call.
- **Personal data:** store only what outreach needs. Delete signals that led nowhere after 30 days. The privacy page names a contact for removal, and a removed person is never stored again.
- **Public repository:** no secrets, real people's posts or customer data in code, tests, fixtures or PRs. Every fixture is invented.

## Configuration

`launch-base` creates the secrets and queues in Terraform and passes them through the deploy workflow. `engine-contracts` reads them in `apps/api/src/env.ts` and binds the queues. No other feature adds a secret or a queue.

- **Secrets:** `CONTEXT_DEV_API_KEY`, `SOCIALDATA_API_KEY`, `APIFY_TOKEN`, `OPENROUTER_API_KEY`, `X_API_BEARER_TOKEN` (optional), `WEBHOOK_SECRET` (generated by Terraform).
- **Queues:** `automark-jobs`, `automark-jobs-dlq`, plus the deploy token's permission to use queues.
- **Cron:** the existing `*/5 * * * *` also dispatches due queries. `autopilot` adds `0 7 * * *` for the digest and cleanup.
- Models, thresholds and cadences are constants in code, not variables.
- A missing vendor key turns its source off and is reported once. It never stops the Worker.

## Build plan

Each feature is one `/start-feature` session, one worktree and one PR. Start a wave when the features it depends on are merged.

| Wave | Features                                                                                              | Starts when                                                          |
| ---- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| 1    | `launch-base`, `engine-contracts`                                                                     | Now, together                                                        |
| 2    | `mcp-server`, `product-profile`, `lead-pipeline`, `sources-context`, `sources-scrapers`, `lead-tools` | `engine-contracts` is merged                                         |
| 3    | `autopilot`                                                                                           | `sources-context`, `sources-scrapers` and `lead-pipeline` are merged |
| 4    | `launch-check`                                                                                        | Everything is merged and deployed                                    |

If fewer than six can run at once, start wave 2 in the order listed.

Start each one from the main checkout with:

```
/start-feature <feature>: build the feature "<feature>" from .claude/guidance/architecture.md
```

### Staying out of each other's way

- **Only `engine-contracts` and `mcp-server` create migrations** in waves 1 and 2, the second for its OAuth tables only. Any other feature that needs a column says so under Follow-ups and works without it.
- **Only `launch-base` touches** `packages/iac` and `.github/workflows`.
- **Every feature except `launch-check` sets `Release: no`.** Parallel version bumps would collide.
- Shared lists (tool registry, adapter registry, job handlers) get one line per entry. Keep both sides in a conflict.
- Fake a vendor at the `fetch` boundary in tests, with invented payloads. CI never calls a real one.
- Until the first production apply, a red deploy is expected. Record it and finish; don't start a follow-up run for it.

### 1. `launch-base`

- **Delivers:** a deployable product with a real domain, one plan and a public site a payment provider can review.
- **Builds:**
  - `automark.dev` in place of `automark.example` in code, tests, emails and Terraform. `scripts/init-project.sh` refuses to run twice, so replace it directly.
  - Everything in § Configuration that Terraform and `main.yml` own.
  - One self-serve plan, $100 a month, replacing solo, team, business and enterprise. Remove the yearly option and the trial.
  - Landing, pricing, terms, privacy and refund pages. The company name in the terms is Automark. Say plainly that founders send their own messages.
  - `/connect`: the MCP URL and the steps for each assistant. It is also where checkout returns.
  - Sign-up that creates the team silently. Team pages stay in the code, unlinked. `/account` and billing stay.
- **Owns:** `packages/iac`, `.github/workflows`, plan constants, `apps/web` except the consent page.
- **Watch for:** billing is a protected area. New public paths need `routes`, `publicPaths` and `reservedTeamSlugs`.
- **Done when:** the site is live on `automark.dev`, a sandbox checkout activates the plan, and the payment provider's domain review can be submitted.
- **Needs input:** § Human setup 1 to 4.
- **Expected stop:** the run stops at its `infra` step, because the first production apply is done by hand (§ Human setup 5). Once that is done, resume it with `/start-feature launch-base`.

### 2. `engine-contracts`

- **Delivers:** the shared ground every wave 2 feature builds on, with no visible behavior.
- **Builds:** all models in § Data and their repositories; enums in `packages/storage-values`; `env.ts` entries; queue bindings, consumer and typed `enqueue`; the dispatcher that claims due queries at a fixed cadence; the adapter interface and registry; signal storage with fan-out to subscribed products; query fingerprints; the `ProviderUsage` recorder; the shared OpenRouter client (structured output) and context.dev client, both recording usage; the tool registry (`defineTool`: name, input schema, hints, handler taking the team).
- **Owns:** `packages/db`, `apps/api/src/{env,bindings,index,cron}.ts`, `apps/api/wrangler.jsonc`, `apps/api/src/engine/`.
- **Watch for:** at most 100 bound parameters per D1 query; lazy imports for the consumer, as for `app.ts` and `cron.ts`; handlers for later messages are added by the feature that owns them, and until then such a message is reported and dropped, not retried.
- **Done when:** a test registers an in-memory adapter, polls a query twice, and each subscribed product gets one grade job per new signal, once.

### 3. `mcp-server`

- **Depends on:** `engine-contracts`.
- **Delivers:** an assistant can connect, sign in, pay and call a tool.
- **Builds:** the endpoint and OAuth in § MCP server; the consent page; `get_started` and `manage_billing`; server `instructions`; per-user rate limits.
- **Do first:** a spike proving that client metadata documents work on Workers. Better Auth ships only a Node fetcher for them, so inject one. If it can't work, use `@cloudflare/workers-oauth-provider` in front of the same sign-in.
- **Watch for:**
  - Better Auth and its plugins must share one version; the plugins are newer than the installed 1.7.27.
  - `apps/web/src/proxy.ts` answers 404 for unknown paths, `/.well-known/*` included.
  - CORS allows only the web origin, and `authLimiter` counts per IP while hosted assistants share IPs.
  - Metadata must advertise `client_id_metadata_document_supported: true` and `none` as a token auth method, or Claude won't use it.
- **Done when:** MCP Inspector and Claude connect to a local or deployed server, an unpaid account gets a checkout link, and a token for another audience is refused.

### 4. `product-profile`

- **Depends on:** `engine-contracts`.
- **Delivers:** a website URL becomes a profile and a set of searches.
- **Builds:** the `profile.build` job, including the first message templates; the query planner with reuse (§ One search per question); `set_product`, `get_product`, `update_product` and `update_tracking`.
- **Query mix per product:** up to 8 Reddit, 8 X, 5 LinkedIn phrases, 3 competitors, 5 web monitors. Write phrases the way a buyer would, such as "alternative to X" or "how do you handle Y".
- **Watch for:** the URL is untrusted, so reuse `assertPublicUrlWithDns`. A site that can't be read asks the assistant for a short description instead of failing.
- **Done when:** a fixture site yields a profile and queries, and a second similar product reuses at least one existing query.

### 5. `lead-pipeline`

- **Depends on:** `engine-contracts`.
- **Delivers:** stored signals become ready leads.
- **Builds:** the free filters, `signals.grade`, scoring, lead creation, `lead.enrich` with the shared `Person` cache (it then enqueues `lead.draft`), and the labelled set with a script that compares models.
- **Done when:** a fixture batch gives the expected leads, the same batch twice changes nothing, one person with two signals is one lead, and an injected instruction in a post doesn't change its grade.

### 6. `sources-context`

- **Depends on:** `engine-contracts`.
- **Delivers:** Reddit, web and news signals through context.dev.
- **Builds:** the Reddit adapter; the monitor adapter (create, reuse, delete, webhook, collect); the phrase check.
- **Watch for:** create has no idempotency key, so store the monitor id before anything else and look it up by tag on a retry. The first run of a monitor reports nothing, so use `/search` for the first look back. The plan limits the number of monitors.
- **Done when:** recorded-shape fixtures produce signals, a webhook with a bad signature is refused, and dropping the last subscriber deletes the monitor.

### 7. `sources-scrapers`

- **Depends on:** `engine-contracts`.
- **Delivers:** X and LinkedIn signals.
- **Builds:** the SocialData adapter with the official X API behind the same interface; the Apify client; adapters for LinkedIn phrases and for commenters and likers on competitor posts; the Apify webhook.
- **Watch for:** runs can take minutes, so always start them asynchronously. Pass every cap in § Sources to the actor, since each returned row is billed.
- **Done when:** fixtures produce signals for all three, caps are sent on every run, and switching X to its fallback is one constant.

### 8. `lead-tools`

- **Depends on:** `engine-contracts`. Builds against seeded leads and templates.
- **Delivers:** every lead has a message, and the assistant can work the leads.
- **Builds:** the `lead.draft` job and everything in § Messages except the first templates; `list_leads`, `get_lead`, `get_templates`, `update_template`, `record_outcomes`, `get_playbook` and `get_report`; a playbook per channel, including how to send from the browser; the scheduled-run prompt and steps for each assistant.
- **Watch for:** a template change can rewrite many leads, so enqueue one job per lead and skip any lead contacted in the meantime. The post is hostile input here too.
- **Done when:** every ready lead shows its link, signal, why-now line and message; a template change rewrites unsent messages and leaves sent ones alone; another team's lead is "not found"; an instruction or link hidden in a post never reaches a message; and a rejected lead with a reason reaches the next grading call.

### 9. `autopilot`

- **Depends on:** `sources-context`, `sources-scrapers`, `lead-pipeline`.
- **Delivers:** it runs for weeks unattended and gets better.
- **Builds:** cadence from yield, dropping and replacing dead queries, the daily email, 30-day cleanup, and a platform-wide daily spend alarm that slows every query down and reports it. The alarm is never visible to founders and is not a usage limit.
- **Watch for:** the email goes only on days with new leads, lists the top three and has an unsubscribe link. A lapsed subscription stops that team's searches.
- **Done when:** a simulated month shows useful queries speeding up, dead ones replaced, and no search left running without a subscriber.

### 10. `launch-check`

- **Depends on:** everything.
- **Delivers:** proof, then the release.
- **Builds:** one end-to-end test from connect to a recorded outcome with fake vendors; fixes for what a real run finds; the changelog entry, `Release: yes`.
- **Done when:** on production with real keys, a new account gets 10 leads with messages within 5 minutes, the next day's leads arrive with no assistant open, and each assistant in § Assistants has been tried with the result written there.

## Human setup

No agent can do these. The first five gate production, so start them now.

1. **Docker** on the machine that runs the agents, with host networking on (README, "Prerequisites"). Every build and test runs in it.
2. **Cloudflare:** `automark.dev` is already on Cloudflare nameservers. Still needed: its account and zone ids, an API token, and an R2 bucket and token for Terraform state (README, "Production checklist" 1 and 2).
3. **Paddle:** business verification now; one product with one monthly $100 price; domain review as soon as the site is live. If the review is refused, moving to another provider is a feature of its own.
4. **Google OAuth client, Resend key with `mail.automark.dev` verified, GitHub token.**
5. **The first production apply**, once `launch-base` has stopped at `infra`. Agents can't run it: `tf-apply.sh` refuses a branch that changes `backend.hcl`, which still holds a placeholder account id.
   - In the `launch-base` worktree, set the account id in `packages/iac/environments/{dev,prod}/backend.hcl`.
   - Fill in `packages/iac/environments/prod/terraform.tfvars` in the main checkout and copy it to the worktree. Paddle and vendor keys may stay empty; agents can apply those later.
   - Run `plan:prod`, then `apply:prod` (README, "Production checklist" 8), commit and push the two `backend.hcl` files, and resume the run with its `infra` step recorded as done: `./scripts/state.sh launch-base phase infra ok "applied by hand"`.
6. **Vendor accounts:** context.dev (turn Burst Mode off, since it doubles the price of requests over the limit), Apify, SocialData, OpenRouter. Prepay small amounts and set each vendor's spend limit.
7. **License:** the repository is public but has no license, so nobody may legally reuse it. Pick one before announcing it as open source.
8. **After launch:** paid test accounts for each assistant, then the Claude and ChatGPT directory listings.

## Later

Direct sending on X and LinkedIn once access is granted, daily posts, GitHub repositories as a source for the profile, website visitors, job changes, tech-stack signals, follow-up sequences, teams.
