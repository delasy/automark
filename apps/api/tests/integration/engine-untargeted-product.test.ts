import { type Prisma, prisma, type Product, repositories, type SignalQuery } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { readFile } from "node:fs/promises";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import type { EngineMessage } from "../../src/engine/messages.js";
import { personKey } from "../../src/engine/person.js";
import { replaceRejectedSearches } from "../../src/engine/replace-searches.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import { env } from "../../src/env.js";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import { poll } from "../helpers/engine-poll.js";
import { acmePlan, deliverJobs } from "../helpers/engine-profile.js";
import { newSignal, resetEngine } from "../helpers/engine-source.js";
import { answerFetch, installFetchRoutes, routeFetch } from "../helpers/fetch-routes.js";
import { completion, CompletionRequestSchema, COMPLETIONS_URL } from "../helpers/openrouter.js";
import { previewTimes, seedUnpaid } from "../helpers/preview.js";

const NOW = new Date("2026-12-24T12:00:00.000Z");
const PRODUCT_ID = "product-recorded";
const ORGANIZATION_ID = "organization-recorded";
const PEOPLE_URL = "https://treg.to/call/contactout.people.search";
const JOBS_URL = "https://treg.to/call/harvestapi.linkedin.search.jobs";
const PERSON_URL = "https://api.context.dev/v1/people/enrich";
const COMPANY_URL = "https://treg.to/call/treg.companies.enrich";

const EVENT_PLAN = {
  titles: ["Studio Owner", "Creative Director"],
  industries: ["Design Services"],
  company_sizes: ["1_10", "11_50"],
  locations: ["Portugal", "Spain"],
  opening: "Office Manager",
  funding_news: ["design studio raises funding"],
};

const PROFILE = {
  name: "Acme",
  url: "https://acme.example",
  description: "Acme reminds late payers for small design studios.",
  offer: "Reminds late payers so you do not have to",
  icp: "Owners of small design studios who wait weeks for payment",
  voice: "Warm and direct",
  painPoints: ["clients pay late", "chasing invoices is awkward"],
  exclusions: ["recruiting agency", "excluded.example"],
  competitors: [
    {
      name: "Rival",
      domain: "rival.example",
      linkedinUrl: "https://linkedin.com/company/rival",
      xHandle: "rival",
    },
    { name: "Twin", domain: "twin.example", linkedinUrl: null, xHandle: null },
    { name: "No Website", domain: null, linkedinUrl: null, xHandle: null },
    ...["lark", "tern", "wren"].map((name) => ({
      name,
      domain: `${name}.example`,
      linkedinUrl: `https://linkedin.com/company/${name}`,
      xHandle: null,
    })),
  ],
} satisfies Partial<Prisma.ProductUncheckedCreateInput>;

const AskedSchema = CompletionRequestSchema.extend({
  response_format: z.object({ json_schema: z.object({ name: z.string() }) }),
});

let asked: Map<string, string[]>;

async function expectRecorded(name: string, actual: string): Promise<void> {
  const file = new URL(`../recorded/${name}.txt`, import.meta.url);
  expect(`${actual}\n`).toBe(await readFile(file, "utf8"));
}

function answerModel(): void {
  asked = new Map();

  routeFetch(COMPLETIONS_URL, async (request) => {
    const body = await request.text();
    const { messages, response_format: format } = AskedSchema.parse(JSON.parse(body));
    const { name } = format.json_schema;
    asked.set(name, [...(asked.get(name) ?? []), body]);

    if (name === "signal_grades") {
      const { signals } = z
        .object({ signals: z.array(z.looseObject({ ref: z.int() })) })
        .parse(JSON.parse(messages[1].content));
      const grades = signals.map(({ ref }) => ({
        ref,
        intent: 90,
        fit: 80,
        kind: "asking",
        whyNow: "Asks for a tool today.",
        company: "",
      }));
      return completion({ grades }, { total_tokens: 900, cost: 0.1 });
    }

    return completion(name === "event_plan" ? EVENT_PLAN : acmePlan, {
      total_tokens: 900,
      cost: 0.1,
    });
  });
}

async function seedProduct(data: Partial<Prisma.ProductUncheckedCreateInput> = {}) {
  await prisma.organization.create({
    data: {
      id: ORGANIZATION_ID,
      name: "Acme",
      slug: "engine-test-recorded",
      subscription: {
        create: { plan: "solo", status: "active", paddleSubscriptionId: "sub_recorded" },
      },
    },
  });
  await prisma.product.create({
    data: { id: PRODUCT_ID, organizationId: ORGANIZATION_ID, ...PROFILE, ...data },
  });

  return storedProduct();
}

async function storedProduct(): Promise<Product> {
  const product = await repositories.product.findById(PRODUCT_ID);

  if (product === null) {
    throw new Error("The product is gone");
  }

  return product;
}

async function seedSignal(
  id: string,
  {
    source,
    ...data
  }: Partial<Prisma.SignalUncheckedCreateInput> & Pick<Prisma.SignalUncheckedCreateInput, "source">,
) {
  return prisma.signal.create({
    data: { id, source, ...newSignal(id), authorHandle: `author-${id}`, ...data },
  });
}

async function seedDecidedLeads(queryId?: string): Promise<void> {
  const decided = [
    { id: "won-1", status: "contacted", role: "Owner at Lark Studio", location: "Porto, Portugal" },
    ...["one", "two", "three"].map((id) => ({
      id: `rejected-${id}`,
      status: "rejected" as const,
      role: "Freelance blogger",
      location: "Springfield, Oregon, United States",
    })),
  ] as const;

  for (const [index, { id, location, role, status }] of decided.entries()) {
    const at = new Date(NOW.getTime() - (index + 1) * time.ONE_HOUR);
    const profileUrl = `https://linkedin.com/in/${id}`;
    const signal = await seedSignal(id, {
      source: "linkedin",
      authorHeadline: role,
      authorProfileUrl: profileUrl,
      text: `Clients of ${id} never pay on time`,
    });
    const person = await prisma.person.create({
      data: { profileUrl, role, location, name: `Person ${id}` },
    });
    await prisma.lead.create({
      data: {
        id,
        organizationId: ORGANIZATION_ID,
        productId: PRODUCT_ID,
        personId: person.id,
        personKey: personKey(signal),
        topSignalId: signal.id,
        topScore: 80,
        messages: {},
        status,
        statusChangedAt: at,
        ...(status === "rejected" && {
          rejectionCode: "wrong_role",
          rejectionReason: `Not a studio owner, case ${id}`,
        }),
      },
    });

    if (queryId !== undefined && status === "rejected") {
      await prisma.signalGrade.create({
        data: {
          productId: PRODUCT_ID,
          organizationId: ORGANIZATION_ID,
          signalId: signal.id,
          queryId,
          leadId: id,
          score: 80,
        },
      });
    }
  }
}

async function seedPending(...signals: ReadonlyArray<Parameters<typeof seedSignal>>) {
  for (const [index, [id, data]] of signals.entries()) {
    const signal = await seedSignal(id, data);
    await prisma.signalGrade.create({
      data: {
        id: `grade-${id}`,
        productId: PRODUCT_ID,
        organizationId: ORGANIZATION_ID,
        signalId: signal.id,
        createdAt: new Date(NOW.getTime() + index),
      },
    });
  }

  return signals.map(([id]) => id);
}

async function seedSearches(product: Product): Promise<SignalQuery> {
  let subscribedAt = NOW.getTime() - time.ONE_DAY;
  const phrase = async (
    source: "linkedin" | "reddit" | "x",
    text: string,
    origin: "keyword" | "planned",
  ) => {
    subscribedAt += time.ONE_MINUTE;
    const { query } = await subscribeProduct(
      { product, source, kind: "asking", spec: { type: "phrase", phrase: text }, origin },
      new Date(subscribedAt),
    );
    return query;
  };
  const ran = await phrase("linkedin", "freelance invoicing software", "planned");
  await phrase("reddit", "invoice reminder tool", "keyword");
  await phrase("x", "unpaid invoices software", "keyword");
  const dropped = await phrase("reddit", "accounting software late", "planned");
  await prisma.signalQuery.update({ where: { id: ran.id }, data: { lastRunAt: NOW } });
  await repositories.productQuery.recordGrades({
    graded: 9,
    leads: 3,
    now: NOW,
    productId: product.id,
    queryId: ran.id,
  });
  await repositories.productQuery.drop({ now: NOW, productId: product.id, queryId: dropped.id });
  return ran;
}

async function searchesOf(productId: string): Promise<string> {
  const subscriptions = await repositories.productQuery.listByProductId(productId);
  const lines = subscriptions.map(({ droppedAt, origin, query: { kind, source, spec } }) =>
    JSON.stringify({ source, kind, spec, origin, isLive: droppedAt === null }),
  );

  return lines.toSorted().join("\n");
}

function jobsSent(): string {
  return sentJobs.map(({ type }) => type).join("\n");
}

async function run(message: EngineMessage): Promise<void> {
  sentJobs.length = 0;
  await expect(deliverJobs([message])).resolves.toEqual(["acknowledged"]);
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  env.CONTEXT_DEV_API_KEY = "context-test-key";
  env.OPENROUTER_API_KEY = "openrouter-test-key";
  env.TREG_TOKEN = "treg-test-token";
  installFetchRoutes();
  await resetEngine();
  await prisma.company.deleteMany();
  answerModel();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

afterAll(async () => {
  await resetEngine();
  await prisma.company.deleteMany();
  await prisma.$disconnect();
});

describe("a product without targeting on D1 (integration)", () => {
  it("asks the grader exactly what it asked before targeting existed", async () => {
    await seedProduct({ status: "ready" });
    await seedDecidedLeads();
    const posts = await seedPending(
      [
        "post-1",
        {
          source: "reddit",
          authorHeadline: "Runs a studio in Springfield, United States",
          text: "My clients never pay on time, any tool for this?",
        },
      ],
      ["post-2", { source: "x", companyName: "Lark", text: "Still waiting for an invoice" }],
    );
    const facts = await seedPending([
      "fact-1",
      {
        source: "linkedin",
        kind: "job_change",
        authorHeadline: "Head of Sales",
        companyName: "Tern Labs",
        text: "Started as Head of Sales at Tern Labs in November 2026.\nTern Labs: Retail, 50 employees, Portugal.",
      },
    ]);

    await run({ type: "signals.grade", productId: PRODUCT_ID, signalIds: posts });
    await run({ type: "signals.grade", productId: PRODUCT_ID, signalIds: facts });

    const [forPosts = "", forFacts = "", ...more] = asked.get("signal_grades") ?? [];
    expect(more).toEqual([]);
    await expectRecorded("signals-grade", forPosts);
    await expectRecorded("signals-grade-stated-facts", forFacts);
  });

  it("asks for the same search plan and subscribes the same searches in a paid build", async () => {
    const product = await seedProduct({ status: "building" });
    await seedSearches(product);

    await run({ type: "profile.build", productId: PRODUCT_ID });

    const [plan = "", ...more] = asked.get("search_plan") ?? [];
    expect(more).toEqual([]);
    await expectRecorded("profile-plan", plan);
    await expectRecorded("profile-plan-searches", await searchesOf(PRODUCT_ID));
    await expectRecorded("profile-plan-jobs", jobsSent());
  });

  it("asks for the same replacements of searches the founder rejected", async () => {
    const product = await seedProduct({ status: "ready" });
    const rejected = await seedSearches(product);
    await seedDecidedLeads(rejected.id);

    await replaceRejectedSearches(NOW);

    const [plan = "", ...more] = asked.get("search_plan") ?? [];
    expect(more).toEqual([]);
    await expectRecorded("rejected-plan", plan);
    await expectRecorded("rejected-plan-searches", await searchesOf(PRODUCT_ID));
  });

  it("asks for the same few searches in a preview", async () => {
    await seedUnpaid({
      ...PROFILE,
      id: PRODUCT_ID,
      status: "building",
      onboardingStep: "payment",
      previewEndsAt: previewTimes.searching(),
    });

    await run({ type: "profile.build", productId: PRODUCT_ID });

    const [plan = "", ...more] = asked.get("search_plan") ?? [];
    expect(more).toEqual([]);
    await expectRecorded("preview-plan", plan);
    await expectRecorded("preview-plan-searches", await searchesOf(PRODUCT_ID));
    await expectRecorded("preview-plan-jobs", jobsSent());
  });

  it("asks for the same buying event filters and sends the vendor the same requests", async () => {
    await seedProduct({
      status: "ready",
      trackedEvents: ["decision_maker", "funding", "hiring_surge", "job_change", "job_opening"],
    });

    await run({ type: "events.plan", productId: PRODUCT_ID });

    const [plan = "", ...more] = asked.get("event_plan") ?? [];
    expect(more).toEqual([]);
    await expectRecorded("profile-events", plan);
    await expectRecorded("profile-events-searches", await searchesOf(PRODUCT_ID));

    const requests: string[] = [];
    const jobsParams = new URLSearchParams({
      search: "office manager",
      location: "Portugal",
      sortBy: "date",
      postedLimit: "month",
      page: "1",
    });
    routeFetch(PEOPLE_URL, async (request) => {
      const maxCost = request.headers.get("x-treg-route-max-cost") ?? "";
      requests.push(`${request.url} ${maxCost} ${await request.text()}`);
      return Response.json({ metadata: {}, profiles: [] });
    });
    routeFetch(`${JOBS_URL}?${jobsParams.toString()}`, async (request) => {
      requests.push(`${request.url} ${request.headers.get("x-treg-route-max-cost") ?? ""}`);
      return Response.json({ elements: [], status: "ok" });
    });

    for (const { query } of await repositories.productQuery.listByProductId(PRODUCT_ID)) {
      if (query.spec.type === "people" || query.spec.type === "jobs") {
        sentJobs.length = 0;
        await expect(poll(query)).resolves.toBe("acknowledged");
      }
    }
    await expectRecorded("profile-events-vendor", requests.toSorted().join("\n"));
  });

  it("drafts a message for a lead, whatever its company turns out to be", async () => {
    await seedProduct({ status: "ready" });
    const signal = await seedSignal("post-1", {
      source: "linkedin",
      authorProfileUrl: "https://linkedin.com/in/robin",
    });
    await prisma.lead.create({
      data: {
        id: "lead-1",
        organizationId: ORGANIZATION_ID,
        productId: PRODUCT_ID,
        personKey: personKey(signal),
        topSignalId: signal.id,
        topScore: 80,
        messages: {},
      },
    });
    answerFetch(PERSON_URL, () =>
      Response.json({
        match: {
          status: "candidate",
          score: 95,
          person: {
            name: { full: "Robin Orbit" },
            location: { display: "Tokyo, Japan" },
            current_role: {
              title: "Head of Ops",
              organization: { name: "Orbit", domain: "excluded.example" },
            },
          },
        },
      }),
    );
    answerFetch(COMPANY_URL, () =>
      Response.json({
        output: {
          name: "Orbit Recruiting Agency",
          domain: "excluded.example",
          website: "https://excluded.example",
          linkedin_url: "https://www.linkedin.com/company/orbit",
          industry: "Mining",
          company_type: "Government Agency",
          employees: 20_000,
          location: "Tokyo",
          country: "JP",
          description: null,
        },
        raw: {},
      }),
    );

    await run({ type: "lead.enrich", leadId: "lead-1" });

    expect(sentJobs).toEqual([{ type: "lead.draft", leadId: "lead-1" }]);
    const lead = await repositories.lead.findById("lead-1");
    expect(lead).toMatchObject({ status: "new", topScore: 80 });
    await expect(prisma.company.findFirstOrThrow()).resolves.toMatchObject({
      industry: "Mining",
      size: "20000",
      type: "Government Agency",
    });
  });
});
