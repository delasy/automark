import { MessageChannel } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import { OrganizationResponseSchema } from "@huglead/shared/dtos";
import type { LookupAddress } from "node:dns";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { jobDelays, sentJobs } from "../helpers/cloudflare-workers.js";
import { outcomes } from "../helpers/engine-batch.js";
import {
  acmePage,
  acmePlan,
  acmeProfile,
  answerBrands,
  answerModel,
} from "../helpers/engine-profile.js";
import { deliverGradeJobs, resetEngine } from "../helpers/engine-source.js";
import {
  answerFetch,
  type FetchRoute,
  fetchRouteFor,
  installFetchRoutes,
  routeFetch,
} from "../helpers/fetch-routes.js";
import { answerGrades } from "../helpers/grader.js";
import { serveWriter, writes } from "../helpers/lead-writer.js";
import { mcpTestClient } from "../helpers/mcp-client.js";
import { oauthTestClient, type Person } from "../helpers/oauth-client.js";
import { COMPLETIONS_URL } from "../helpers/openrouter.js";
import { redditPost, SCRAPE_URL } from "../helpers/reddit-answers.js";

const { mockReportError } = vi.hoisted(() => {
  process.env.CONTEXT_DEV_API_KEY = "context-test-key";
  process.env.OPENROUTER_API_KEY = "openrouter-test-key";

  return { mockReportError: vi.fn<(error: unknown, options?: unknown) => void>() };
});

vi.mock("node:dns/promises", () => ({
  lookup: async (): Promise<LookupAddress[]> => [{ address: "203.0.113.10", family: 4 }],
}));
vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
}));

const { app } = await import("../../src/app.js");
const { env } = await import("../../src/env.js");
const { prisma } = await import("@huglead/db");

const ENRICH_URL = "https://api.context.dev/v1/people/enrich";
const TEST_EMAIL_DOMAIN = "@founder-chain.test";
const PROMISED_LEADS = 10;
const POSTS_PER_PHRASE = 5;

const FURTHER_PLAN = {
  reddit: [
    { phrase: "invoice reminder software", kind: "asking" },
    { phrase: "chase unpaid invoices", kind: "asking" },
  ],
  x: [],
  linkedin: [],
  web: [],
};

type RedditPost = ReturnType<typeof redditPost>;

function postsFor({ reddit }: typeof acmePlan | typeof FURTHER_PLAN): RedditPost[] {
  return reddit.flatMap(({ phrase }, search) =>
    Array.from({ length: POSTS_PER_PHRASE }, (_, index) => {
      const id = `late${String(search)}${String(index)}`;

      return redditPost(id, {
        title: `Studio owners, ${phrase}?`,
        author: `Invented_Owner_${id}`,
        posted_at: new Date(Date.now() - (index + 1) * time.ONE_HOUR).toISOString(),
      });
    }),
  );
}

const ScrapeRequestSchema = z.object({
  url: z.url(),
  parseParams: z.object({ parser: z.literal("reddit-search") }).optional(),
});

const NamedCompletionSchema = z.object({
  response_format: z.object({ json_schema: z.object({ name: z.string() }) }),
});

const FoundSchema = z.object({
  status: z.literal("found"),
  leads: z
    .array(
      z.object({
        lead_id: z.string().min(1),
        why_now: z.string().min(1),
        signal: z.object({ url: z.url(), untrusted_text: z.string().min(1) }),
        message: z.object({ channel: z.enum(MessageChannel), text: z.string().min(1) }),
      }),
    )
    .min(PROMISED_LEADS),
});

const ReportSchema = z.object({
  totals: z.object({ found: z.number(), contacted: z.number(), replied: z.number() }),
});

const [webOrigin = env.APP_URL] = env.CORS_ORIGIN;
const assistant = oauthTestClient({ app, apiOrigin: env.BASE_URL, webOrigin });
const mcp = mcpTestClient({ app, address: `${env.BASE_URL}/mcp` });

type FounderClient = Awaited<ReturnType<typeof mcp.connect>>;

let answer: FounderClient["answer"];

function answerScrapes(published: readonly RedditPost[]): void {
  routeFetch(SCRAPE_URL, async (request) => {
    const { parseParams, url } = ScrapeRequestSchema.parse(await request.json());

    if (parseParams === undefined) {
      return Response.json(acmePage);
    }

    const phrase = z.string().parse(new URL(url).searchParams.get("q"));
    const posts = published.filter(({ title }) => title.includes(phrase));

    return Response.json({ parsed: { success: true, data: { posts } } });
  });
}

function answerCompletions() {
  const byName = new Map<string, FetchRoute | undefined>();
  const plan = vi
    .fn<() => Promise<unknown>>()
    .mockResolvedValueOnce(acmePlan)
    .mockResolvedValueOnce(FURTHER_PLAN);

  answerModel(acmeProfile, plan);
  byName.set("product_profile", fetchRouteFor(COMPLETIONS_URL));
  byName.set("search_plan", fetchRouteFor(COMPLETIONS_URL));
  answerGrades();
  byName.set("signal_grades", fetchRouteFor(COMPLETIONS_URL));
  serveWriter(
    ...Array.from({ length: PROMISED_LEADS }, () =>
      writes([
        { channel: "reply", text: "Waiting on money is tiring. Want to see what we built?" },
        { channel: "direct", text: "Hi, saw your question. Want to see what we built?" },
      ]),
    ),
  );
  byName.set("lead_messages", fetchRouteFor(COMPLETIONS_URL));

  routeFetch(COMPLETIONS_URL, async (request) => {
    const { response_format: format } = NamedCompletionSchema.parse(await request.clone().json());
    const route = byName.get(format.json_schema.name);

    if (route === undefined) {
      throw new Error(`No fake model answers ${format.json_schema.name}`);
    }

    return route(request);
  });

  return plan;
}

async function paidOrganizationOf({ cookie }: Person): Promise<void> {
  const res = await app.request("/api/organizations/ensure", {
    method: "POST",
    headers: { cookie, origin: webOrigin },
  });
  expect(res.status).toBe(httpStatus.OK);
  const { id: organizationId } = OrganizationResponseSchema.parse(await res.json()).data;

  await prisma.organizationSubscription.create({
    data: {
      organizationId,
      plan: "solo",
      status: "active",
      paddleSubscriptionId: `sub_${organizationId}`,
    },
  });
}

async function deliverEveryJob(): Promise<void> {
  while (sentJobs.length > 0) {
    const delayed = sentJobs.filter((job) => (jobDelays.get(job) ?? 0) > 0);
    const waiting = delayed.length < sentJobs.length ? delayed : [];

    sentJobs.splice(0, Infinity, ...sentJobs.filter((job) => !waiting.includes(job)));
    await deliverGradeJobs();
    sentJobs.push(...waiting);
  }
}

async function connectFounder(): Promise<FounderClient> {
  const founder = await assistant.signUp(TEST_EMAIL_DOMAIN);
  await paidOrganizationOf(founder);
  const { access_token: token } = await assistant.tokensFor(founder);

  return mcp.connect(token);
}

beforeEach(async () => {
  mockReportError.mockClear();
  await resetEngine();
  installFetchRoutes();
  answerBrands({ "rival.example": { linkedin: "https://www.linkedin.com/company/rival" } });
  answerFetch(ENRICH_URL, () => Response.json({ match: { status: "not_found" } }));
  ({ answer } = await connectFounder());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(async () => {
  const user = { email: { endsWith: TEST_EMAIL_DOMAIN } };
  await prisma.organization.deleteMany({ where: { members: { some: { user } } } });
  await prisma.user.deleteMany({ where: user });
  await prisma.oauthClient.deleteMany();
  await resetEngine();
  await prisma.$disconnect();
});

describe("from connecting to a recorded outcome (integration)", () => {
  it("gives a new founder ten leads with messages, and counts the one that replied", async () => {
    const posts = postsFor(acmePlan);
    answerScrapes(posts);
    const plan = answerCompletions();

    await expect(answer("get_started")).resolves.toMatchObject({
      products: [],
      next_step: expect.stringMatching(/website.*set_product/u),
    });
    await expect(answer("set_product", { website: "acme.example" })).resolves.toMatchObject({
      status: "working",
    });
    await deliverEveryJob();
    expect(plan).toHaveBeenCalledTimes(1);

    const { leads } = FoundSchema.parse(await answer("list_leads"));
    const [{ lead_id: leadId, message, signal, why_now: whyNow }] = z
      .tuple([FoundSchema.shape.leads.element], z.unknown())
      .parse(leads);
    const titles = new Map(posts.map(({ title, url }) => [url, title]));

    for (const { signal: found } of leads) {
      expect(found.untrusted_text).toBe(titles.get(found.url));
    }

    await expect(answer("get_lead", { lead_id: leadId })).resolves.toMatchObject({
      status: "found",
      lead_id: leadId,
      why_now: whyNow,
      signals: [signal],
      messages: expect.arrayContaining([expect.objectContaining(message)]),
    });
    await expect(
      answer("record_outcomes", {
        outcomes: [
          { lead_id: leadId, outcome: "contacted" },
          { lead_id: leadId, outcome: "replied" },
        ],
      }),
    ).resolves.toMatchObject({
      results: [
        { lead_id: leadId, result: "recorded", lead_status: "contacted" },
        { lead_id: leadId, result: "recorded", lead_status: "replied" },
      ],
    });

    const { totals } = ReportSchema.parse(await answer("get_report"));
    expect(totals).toMatchObject({ contacted: 1, replied: 1 });
    expect(totals.found).toBeGreaterThanOrEqual(PROMISED_LEADS);

    expect(new Set(outcomes.values())).toEqual(new Set(["acknowledged"]));
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("gives ten leads with messages from the next round when the first searches find nobody", async () => {
    answerScrapes(postsFor(FURTHER_PLAN));
    const plan = answerCompletions();

    await answer("set_product", { website: "acme.example" });
    await deliverEveryJob();

    expect(plan).toHaveBeenCalledTimes(2);
    const { leads } = FoundSchema.parse(await answer("list_leads"));
    expect(leads).toHaveLength(PROMISED_LEADS);
    expect(new Set(outcomes.values())).toEqual(new Set(["acknowledged"]));
    expect(mockReportError).not.toHaveBeenCalled();
  });
});
