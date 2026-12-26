import { type BuyingEvent, prisma, repositories, type SignalSource } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import assert from "node:assert/strict";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { buildProfileJob } from "../../src/engine/jobs/build-profile.job.js";
import type { EngineMessage, EngineMessageOf } from "../../src/engine/messages.js";
import { planSearches } from "../../src/engine/profile/plan-searches.js";
import { storeSignals } from "../../src/engine/signals.js";
import type { SignalSources } from "../../src/engine/sources/registry.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import type { ToolOrganization } from "../../src/engine/tools/define-tool.js";
import { getProductTool } from "../../src/engine/tools/get-product.tool.js";
import { setProductTool } from "../../src/engine/tools/set-product.tool.js";
import { failNextSend, jobDelays, sentJobs } from "../helpers/cloudflare-workers.js";
import {
  acmePage,
  acmePlan,
  acmeProfile,
  answerBrands,
  answerModel,
  answerScrape,
  changeProducts,
  deliverBuildJobs,
  storedProducts,
  vendorFailure,
} from "../helpers/engine-profile.js";
import {
  gradeJobsOf,
  memorySource,
  newSignal,
  resetEngine,
  seedOrganization,
  seedSubscriber,
  storedQuery,
} from "../helpers/engine-source.js";
import { installFetchRoutes } from "../helpers/fetch-routes.js";

vi.hoisted(() => {
  process.env.CONTEXT_DEV_API_KEY = "context-test-key";
  process.env.OPENROUTER_API_KEY = "openrouter-test-key";
});

vi.mock("node:dns/promises", () => ({
  lookup: async () => [{ address: "203.0.113.10", family: 4 }],
}));
vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: vi.fn(),
}));

const RETRIED = [{ retryAfterSeconds: 30 }];
const FULL_MIX = { reddit: 8, x: 8, linkedin: 5, web: 5, competitor: 1 };

const SearchesSchema = z.array(z.strictObject({ phrase: z.string(), kind: z.string() }));
const PlanInputSchema = z.object({ existing_searches: z.record(z.string(), SearchesSchema) });
const WatchingSchema = z.object({
  phrases: z.array(z.looseObject({ phrase: z.string(), source: z.string() })),
  competitors: z.array(z.unknown()),
});

let organization: ToolOrganization;

async function newOrganization(name: string): Promise<ToolOrganization> {
  return { organizationId: await seedOrganization(name), role: "owner", userId: "user-1" };
}

async function startBuild(
  website = "acme.example",
  description?: string,
): Promise<EngineMessage[]> {
  await setProductTool.call(organization, { website, description });
  return [...sentJobs];
}

async function deliverBuild(sources: SignalSources = memorySource().sources): Promise<unknown[]> {
  return deliverBuildJobs({
    "profile.build": async () => (message) => buildProfileJob(message, sources),
  });
}

async function redeliver(jobs: readonly EngineMessage[]): Promise<unknown[]> {
  sentJobs.splice(0, Infinity, ...jobs);
  return deliverBuild();
}

async function storedProduct() {
  const [product] = await storedProducts(organization);

  if (product === undefined) {
    throw new Error("The organization has no product");
  }

  return product;
}

async function watching() {
  const answer = await getProductTool.call(organization, {});
  const { competitors, phrases } = WatchingSchema.parse(answer.watching);

  return {
    competitors,
    phrases: phrases.toSorted((left, right) =>
      `${left.source} ${left.phrase}`.localeCompare(`${right.source} ${right.phrase}`),
    ),
  };
}

async function watchedPhrases(source: SignalSource): Promise<string[]> {
  const { phrases } = await watching();
  return phrases.flatMap((search) => (search.source === source ? [search.phrase] : []));
}

async function liveSearches() {
  const { id } = await storedProduct();
  const subscriptions = await repositories.productQuery.listByProductId(id);

  return subscriptions.flatMap(({ droppedAt, query }) => (droppedAt === null ? [query] : []));
}

async function liveCounts(): Promise<Record<string, number>> {
  const searches = await liveSearches();
  const buckets = Map.groupBy(searches, ({ source, spec }) =>
    spec.type === "phrase" ? source : spec.type,
  );

  return Object.fromEntries([...buckets].map(([bucket, { length }]) => [bucket, length]));
}

async function liveCompetitorSearches(): Promise<string[]> {
  const searches = await liveSearches();

  return searches
    .flatMap(({ spec }) => ("domain" in spec ? [`${spec.type} of ${spec.domain}`] : []))
    .toSorted();
}

function bothSearchesOf(...names: string[]): string[] {
  return names
    .flatMap((name) => [`competitor of ${name}.example`, `followers of ${name}.example`])
    .toSorted();
}

function answerProfilesOf(...names: string[]): void {
  answerBrands(
    Object.fromEntries(
      names.map((name) => [
        `${name}.example`,
        { linkedin: `https://linkedin.com/company/${name}`, x: `https://x.com/${name}` },
      ]),
    ),
  );
}

function profileNaming(...names: string[]) {
  return {
    ...acmeProfile,
    competitors: names.map((name) => ({ name, domain: `${name}.example` })),
  };
}

function failNextProductWrite(): void {
  vi.spyOn(repositories.product, "updateIfUnchanged").mockRejectedValueOnce(new Error("D1 lost"));
}

async function buyerSearchIds(): Promise<string[]> {
  const searches = await liveSearches();

  return searches
    .flatMap(({ id, source, spec }) => (spec.type === "phrase" && source !== "web" ? [id] : []))
    .toSorted();
}

function roundJobs(): Array<EngineMessageOf<"searches.extend">> {
  return sentJobs.filter((job) => job.type === "searches.extend");
}

function manyPhrases(topic: string, kind: string, count = 10) {
  return Array.from({ length: count }, (_, index) => ({
    phrase: `${topic} story ${String(index)}`,
    kind,
  }));
}

function overfullPlan(topic: string) {
  return {
    reddit: manyPhrases(topic, "asking"),
    x: manyPhrases(topic, "describing"),
    linkedin: manyPhrases(topic, "complaining"),
    web: manyPhrases(topic, "launch"),
  };
}

beforeEach(async () => {
  installFetchRoutes();
  await resetEngine();
  answerScrape(acmePage);
  answerBrands({ "rival.example": { linkedin: "https://linkedin.com/company/rival" } });
  organization = await newOrganization("founder");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("planning searches on D1 (integration)", () => {
  it("watches the usable part of a plan within the mix, and shows it without shared data", async () => {
    answerBrands({
      "rival.example": { linkedin: "https://linkedin.com/company/rival" },
      "twin.example": { x: "https://x.com/twin" },
      "third.example": {},
    });
    answerModel(
      {
        ...acmeProfile,
        competitors: [
          { name: "Rival", domain: "rival.example" },
          { name: "Twin", domain: "twin.example" },
          { name: "Third", domain: "third.example" },
        ],
      },
      {
        reddit: [
          { phrase: '"Clients" NEVER -pay', kind: "complaining" },
          { phrase: "pay, clients never!", kind: "asking" },
          { phrase: "invoicing", kind: "asking" },
          { phrase: "one two three four five six seven eight nine", kind: "asking" },
          { phrase: "?!", kind: "asking" },
          { phrase: `${"a".repeat(60)} ${"b".repeat(60)}`, kind: "asking" },
          ...manyPhrases("studio", "describing"),
        ],
        x: [{ phrase: "Doesn't anyone pay?", kind: "asking" }],
        linkedin: [],
        web: manyPhrases("agency", "hiring"),
      },
    );
    await startBuild();

    await expect(deliverBuild()).resolves.toEqual(["acknowledged"]);

    const { id: productId } = await storedProduct();
    const [complaint] = await prisma.signalQuery.findMany({ where: { kind: "complaining" } });
    await repositories.productQuery.recordGrades({
      graded: 3,
      leads: 2,
      now: new Date(),
      productId,
      queryId: complaint?.id ?? "",
    });
    await prisma.signalQuery.updateMany({ data: { leadCount: 9 } });

    const stories = (count: number, search: { phrase: string; source: string; kind: string }) =>
      Array.from({ length: count }, (_, index) => ({
        ...search,
        phrase: `${search.phrase} ${String(index)}`,
        leads_found: 0,
      }));
    await expect(watching()).resolves.toEqual({
      phrases: [
        { phrase: "clients never pay", source: "reddit", kind: "complaining", leads_found: 2 },
        ...stories(7, { phrase: "studio story", source: "reddit", kind: "describing" }),
        ...stories(5, { phrase: "agency story", source: "web", kind: "hiring" }),
        { phrase: "doesn't anyone pay", source: "x", kind: "asking", leads_found: 0 },
      ],
      competitors: [
        { name: "Rival", domain: "rival.example", leads_found: 0, watched: true },
        { name: "Twin", domain: "twin.example", leads_found: 0, watched: true },
        { name: "Third", domain: "third.example", leads_found: 0, watched: false },
      ],
    });
  });

  it("reads new followers of a competitor daily, next to its LinkedIn search and in a room of their own", async () => {
    answerProfilesOf("rival", "twin", "third");
    answerModel(profileNaming("rival", "twin", "third"), overfullPlan("only"));
    await startBuild();

    await expect(deliverBuild()).resolves.toEqual(["acknowledged"]);

    await expect(liveCounts()).resolves.toEqual({ ...FULL_MIX, competitor: 3, followers: 3 });
    const searches = await liveSearches();
    const { id: productId } = await storedProduct();
    expect(searches.filter(({ spec }) => spec.type === "followers")).toMatchObject(
      ["rival", "twin", "third"].map((name) => ({
        source: "x",
        kind: "engaging",
        spec: { type: "followers", domain: `${name}.example`, xHandle: name },
        intervalMinutes: 1440,
      })),
    );

    const [linkedinSearch, followerSearch] = searches.filter(
      ({ spec }) => "domain" in spec && spec.domain === "rival.example",
    );
    for (const [search, leads] of [
      [linkedinSearch, 2],
      [followerSearch, 1],
    ] as const) {
      await repositories.productQuery.recordGrades({
        graded: 5,
        leads,
        now: new Date(),
        productId,
        queryId: search?.id ?? "",
      });
    }
    await expect(watching()).resolves.toMatchObject({
      competitors: [
        { domain: "rival.example", leads_found: 3, watched: true },
        { domain: "twin.example", leads_found: 0, watched: true },
        { domain: "third.example", leads_found: 0, watched: true },
      ],
    });
  });

  it.each<{ events: BuyingEvent[]; jobs: number; news: string[] }>([
    { events: ["job_change"], jobs: 1, news: ["studio opens online"] },
    { events: [], jobs: 0, news: ["studio opens online"] },
    {
      events: ["funding", "hiring_surge"],
      jobs: 1,
      news: ["studio hires designers", "studio opens online", "studio raises funding"],
    },
  ])("keeps only the web news of the events $events", async ({ events, jobs, news }) => {
    answerModel(acmeProfile, {
      ...acmePlan,
      web: [
        { phrase: "studio raises funding", kind: "funding" },
        { phrase: "studio hires designers", kind: "hiring" },
        { phrase: "studio opens online", kind: "launch" },
      ],
    });
    await startBuild();
    const product = await storedProduct();
    const { id } = product;
    await repositories.product.saveProgress(product, { trackedEvents: events });

    await expect(deliverBuild()).resolves.toEqual(["acknowledged"]);

    await expect(watchedPhrases("web")).resolves.toEqual(news);
    expect(sentJobs.filter(({ type }) => type === "events.plan")).toEqual(
      Array.from({ length: jobs }, () => ({ type: "events.plan", productId: id })),
    );
  });

  it("polls new searches once at once where the source is on, stores the others, and queues the next round", async () => {
    answerModel(acmeProfile);
    await startBuild();

    await deliverBuild();

    const searches = await liveSearches();
    const polled = searches.flatMap(({ id, source }) =>
      source === "reddit" ? [{ type: "query.poll", queryId: id }] : [],
    );
    expect(polled).toHaveLength(2);
    expect(searches).toHaveLength(6);
    expect(sentJobs.slice(0, -1)).toHaveLength(2);
    expect(sentJobs).toEqual(expect.arrayContaining(polled));
    await expect(
      prisma.productQuery.groupBy({ by: ["origin"], _count: true, orderBy: { origin: "asc" } }),
    ).resolves.toEqual([
      { origin: "competitor", _count: 1 },
      { origin: "planned", _count: 5 },
    ]);
    const [round, ...others] = roundJobs();
    expect(others).toEqual([]);
    expect(round).toMatchObject({ productId: (await storedProduct()).id, round: 2 });
    expect(round?.queryIds.toSorted()).toEqual(await buyerSearchIds());
    expect(round?.queryIds).toHaveLength(4);
    expect(round === undefined ? undefined : jobDelays.get(round)).toBe(120);
    await expect(storedProduct()).resolves.toMatchObject({ status: "ready" });
  });

  it("shares the searches of a similar product, reworded or of another kind, and grades their recent signals", async () => {
    answerModel(acmeProfile);
    await startBuild();
    await deliverBuild();
    const shared = await liveSearches();
    const daysAgo = (days: number) => new Date(Date.now() - days * time.ONE_DAY);

    for (const query of shared.filter(({ kind }) => kind === "asking")) {
      await storeSignals(query, [newSignal("old", { postedAt: daysAgo(31) })], daysAgo(10));
      await storeSignals(query, [newSignal("recent", { postedAt: daysAgo(29) })], daysAgo(10));
    }

    await subscribeProduct({
      product: await seedSubscriber("bakery"),
      source: "web",
      kind: "hiring",
      spec: { type: "phrase", phrase: "bakery needs night staff" },
    });
    const searchCount = await prisma.signalQuery.count();
    sentJobs.length = 0;

    organization = await newOrganization("second");
    const plan = vi.fn(async (input: unknown) => {
      const { reddit = [], x = [] } = PlanInputSchema.parse(input).existing_searches;

      return {
        reddit: reddit.map(({ kind, phrase }) =>
          kind === "asking"
            ? { kind: "describing", phrase }
            : { kind, phrase: phrase.toUpperCase().split(" ").toReversed().join(", ") },
        ),
        x,
        linkedin: [],
        web: [],
      };
    });
    answerModel(
      {
        ...acmeProfile,
        name: "Billow",
        offer: "Chases late payers for studios",
        pain_points: ["clients pay late", "hiring someone to chase invoices"],
        competitors: [],
      },
      plan,
    );
    await startBuild("billow.example");
    await expect(deliverBuild()).resolves.toEqual(["acknowledged"]);

    expect(plan).toHaveBeenCalledExactlyOnceWith({
      profile: expect.objectContaining({ name: "Billow", offer: "Chases late payers for studios" }),
      room: { reddit: 8, x: 8, linkedin: 5, web: 5 },
      existing_searches: {
        ...acmePlan,
        reddit: expect.arrayContaining(acmePlan.reddit),
      },
      known_phrases: { reddit: [], x: [], linkedin: [], web: [] },
    });
    const reused = await liveSearches();
    expect(reused.map(({ id }) => id).toSorted()).toEqual(
      shared.flatMap(({ id, source }) => (["reddit", "x"].includes(source) ? [id] : [])).toSorted(),
    );
    await expect(prisma.signalQuery.count()).resolves.toBe(searchCount);
    await expect(gradeJobsOf(await storedProduct())).resolves.toEqual([["recent"]]);
    expect(sentJobs.map(({ type }) => type)).toEqual(["signals.grade", "searches.extend"]);
  });

  it("plans only into the room left, sees what earlier phrases brought, and never takes back a dropped phrase", async () => {
    answerModel(acmeProfile);
    await startBuild();
    await deliverBuild();
    const { id: productId } = await storedProduct();
    const dropped = (await liveSearches()).filter(({ kind }) =>
      ["asking", "engaging"].includes(kind),
    );

    const now = new Date();
    const ran = (await liveSearches()).filter(({ source }) => source !== "x");

    for (const { id: queryId, kind } of ran) {
      const [graded, leads] = kind === "asking" ? [12, 1] : [40, 0];
      await prisma.signalQuery.update({ where: { id: queryId }, data: { lastRunAt: now } });
      await repositories.productQuery.recordGrades({ graded, leads, now, productId, queryId });
    }

    for (const { id: queryId } of dropped) {
      await repositories.productQuery.drop({ now, productId, queryId });
    }

    await changeProducts(organization, { status: "building" });
    const plan = vi.fn(async () => ({
      reddit: [
        { phrase: "chase invoices: how do you?", kind: "describing" },
        { phrase: "on time, clients never pay", kind: "asking" },
        ...manyPhrases("studio", "asking"),
      ],
      x: [],
      linkedin: [],
      web: [],
    }));
    answerModel(acmeProfile, plan);
    await expect(redeliver([{ type: "profile.build", productId }])).resolves.toEqual([
      "acknowledged",
    ]);

    expect(dropped).toHaveLength(2);
    expect(plan).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        room: { reddit: 7, x: 7, linkedin: 4, web: 4 },
        existing_searches: { reddit: [], x: [], linkedin: [], web: [] },
        known_phrases: {
          reddit: expect.arrayContaining([
            { phrase: "clients never pay on time", posts: 40, leads: 0 },
            { phrase: "how do you chase invoices", posts: 12, leads: 1 },
          ]),
          x: [{ phrase: "still waiting for payment" }],
          linkedin: [{ phrase: "late payments hurt studios", posts: 40, leads: 0 }],
          web: [{ phrase: "design studio raises funding", posts: 40, leads: 0 }],
        },
      }),
    );
    await expect(watchedPhrases("reddit")).resolves.toEqual([
      "clients never pay on time",
      ...manyPhrases("studio", "asking", 7).map(({ phrase }) => phrase),
    ]);
    await expect(watching()).resolves.toMatchObject({
      competitors: [{ domain: "rival.example", watched: true }],
    });
  });

  it("never plans a competitor whose search was dropped for a finished product", async () => {
    answerModel(acmeProfile);
    await startBuild();
    await deliverBuild();
    const { id: productId } = await storedProduct();
    const product = await repositories.product.findById(productId);
    const subscriptions = await repositories.productQuery.listByProductId(productId);
    assert(product);

    const planned = await planSearches(
      product,
      subscriptions.map((search) => ({ ...search, droppedAt: new Date() })),
    );

    expect(subscriptions.filter(({ query }) => query.spec.type === "competitor")).toHaveLength(1);
    expect(planned.filter(({ spec }) => spec.type === "competitor")).toEqual([]);
  });
});

describe("retrying a build on D1 (integration)", () => {
  it("keeps the profile and the mix when planning and then subscribing fail part-way", async () => {
    const scrapes = answerScrape(acmePage);
    const writes = vi.fn(async () => acmeProfile);
    const plans = vi
      .fn<() => Promise<unknown>>()
      .mockResolvedValueOnce(vendorFailure(httpStatus.SERVICE_UNAVAILABLE, "INTERNAL_ERROR"))
      .mockResolvedValueOnce(overfullPlan("first"))
      .mockResolvedValueOnce(overfullPlan("second"));
    answerModel(writes, plans);
    const jobs = await startBuild();

    await expect(deliverBuild()).resolves.toEqual(RETRIED);
    await expect(liveSearches()).resolves.toEqual([]);

    const subscribe = repositories.productQuery.subscribe.bind(repositories.productQuery);
    const subscribing = vi.spyOn(repositories.productQuery, "subscribe");
    subscribing.mockImplementation(async (...input) => {
      if (subscribing.mock.calls.length === 6) {
        throw new Error("D1 lost");
      }

      return subscribe(...input);
    });
    await expect(redeliver(jobs)).resolves.toEqual(RETRIED);
    await expect(liveCounts()).resolves.toEqual({ competitor: 1, reddit: 4 });

    await expect(redeliver(jobs)).resolves.toEqual(["acknowledged"]);
    await expect(liveCounts()).resolves.toEqual(FULL_MIX);
    expect(roundJobs().map(({ queryIds }) => queryIds.toSorted())).toEqual([
      await buyerSearchIds(),
    ]);
    await expect(storedProduct()).resolves.toMatchObject({ status: "ready" });
    expect(scrapes).toHaveLength(1);
    expect(writes).toHaveBeenCalledTimes(1);
  });

  it("only finishes the build when an earlier attempt filled the mix", async () => {
    const model = answerModel(acmeProfile, async () => {
      failNextProductWrite();
      return overfullPlan("only");
    });
    const jobs = await startBuild();
    await expect(deliverBuild()).resolves.toEqual(RETRIED);
    const searches = await liveSearches();
    const calls = model.length;
    const [firstTry] = roundJobs();

    await expect(redeliver(jobs)).resolves.toEqual(["acknowledged"]);

    expect(firstTry?.queryIds).toHaveLength(21);
    expect(roundJobs()).toEqual([firstTry]);

    await expect(storedProduct()).resolves.toMatchObject({ status: "ready" });
    await expect(liveSearches()).resolves.toEqual(searches);
    expect(model).toHaveLength(calls);
  });

  it("sends the grade jobs that the queue refused before the retry", async () => {
    const query = {
      source: "reddit",
      kind: "asking",
      spec: { type: "phrase", phrase: "how do you chase invoices" },
    } as const;
    const { query: shared } = await subscribeProduct({
      ...query,
      product: await seedSubscriber("first"),
    });
    await storeSignals(shared, [newSignal("recent")], new Date());
    answerModel({ ...acmeProfile, competitors: [] }, async () => {
      failNextSend(new Error("queue unavailable"));
      return {
        reddit: [query.spec].map(({ phrase }) => ({ phrase, kind: query.kind })),
        x: [],
        linkedin: [],
        web: [],
      };
    });
    sentJobs.length = 0;
    const jobs = await startBuild();

    await expect(deliverBuild()).resolves.toEqual(RETRIED);
    await expect(gradeJobsOf(await storedProduct())).resolves.toEqual([]);

    answerModel(acmeProfile);
    await expect(redeliver(jobs)).resolves.toEqual(["acknowledged"]);

    await expect(gradeJobsOf(await storedProduct())).resolves.toEqual([["recent"]]);
    await expect(storedQuery(shared)).resolves.toMatchObject({ status: "active" });
  });

  it("tries again when a plan has no usable search", async () => {
    const empty = {
      reddit: [{ phrase: "invoicing", kind: "asking" }],
      x: [],
      linkedin: [],
      web: [],
    };
    answerModel({ ...acmeProfile, competitors: [] }, empty);
    const jobs = await startBuild();

    await expect(deliverBuild()).resolves.toEqual(RETRIED);
    await expect(getProductTool.call(organization, {})).resolves.toMatchObject({
      status: "working",
    });

    answerModel(acmeProfile);
    await expect(redeliver(jobs)).resolves.toEqual(["acknowledged"]);
    await expect(getProductTool.call(organization, {})).resolves.toMatchObject({ status: "ready" });
    await expect(watchedPhrases("x")).resolves.toEqual(["still waiting for payment"]);
  });

  it("watches the competitors of a rewritten profile instead of those of the profile it replaced", async () => {
    const unfinishedPlan = async () => {
      failNextProductWrite();
      return acmePlan;
    };
    const startAgain = async (description: string) => {
      sentJobs.length = 0;
      await changeProducts(organization, { updatedAt: new Date(Date.now() - time.TEN_MINUTES) });
      await startBuild("acme.example", description);
    };
    const replaced = ["rival", "twin", "third"];
    answerProfilesOf(...replaced, "newcomer");
    answerModel(profileNaming(...replaced), unfinishedPlan);
    await startBuild();
    await expect(deliverBuild()).resolves.toEqual(RETRIED);
    await expect(liveCompetitorSearches()).resolves.toEqual(bothSearchesOf(...replaced));

    answerModel(profileNaming("newcomer", "twin"), unfinishedPlan);
    await startAgain("Acme reminds late payers.");
    await expect(deliverBuild()).resolves.toEqual(RETRIED);
    await expect(liveCompetitorSearches()).resolves.toEqual(bothSearchesOf("newcomer", "twin"));

    answerModel(profileNaming("twin", "rival"));
    await startAgain("Acme reminds late payers of design studios.");
    await expect(deliverBuild()).resolves.toEqual(["acknowledged"]);

    await expect(liveCompetitorSearches()).resolves.toEqual(bothSearchesOf("rival", "twin"));
    await expect(watching()).resolves.toMatchObject({
      competitors: [
        { domain: "twin.example", watched: true },
        { domain: "rival.example", watched: true },
      ],
    });
  });

  it.each([
    { given: "a description", description: "Acme reminds late payers.", reads: 2 },
    { given: "nothing new", description: undefined, reads: 1 },
  ])(
    "watches only the plan of the build started again with $given while an older attempt was planning",
    async ({ description, reads }) => {
      const scrapes = answerScrape(acmePage);
      const plans = vi
        .fn<() => Promise<unknown>>()
        .mockImplementationOnce(async () => {
          await changeProducts(organization, {
            updatedAt: new Date(Date.now() - time.TEN_MINUTES),
          });
          await startBuild("acme.example", description);
          return overfullPlan("older");
        })
        .mockResolvedValueOnce(acmePlan);
      answerModel(acmeProfile, plans);
      await startBuild();

      await expect(deliverBuild()).resolves.toEqual(["acknowledged"]);
      await expect(storedProduct()).resolves.toMatchObject({ status: "building" });
      await expect(liveSearches()).resolves.toEqual([]);

      await expect(deliverBuild()).resolves.toEqual(["acknowledged"]);
      await expect(storedProduct()).resolves.toMatchObject({ status: "ready" });
      await expect(liveCounts()).resolves.toEqual({
        competitor: 1,
        reddit: 2,
        x: 1,
        linkedin: 1,
        web: 1,
      });
      expect(scrapes).toHaveLength(reads);
    },
  );
});
