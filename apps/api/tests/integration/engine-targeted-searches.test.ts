import {
  type Prisma,
  prisma,
  type Product,
  type ProductQueryOrigin,
  repositories,
  type SignalSource,
} from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import assert from "node:assert/strict";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { applyTargetingJob } from "../../src/engine/jobs/apply-targeting.job.js";
import { buildProfileJob } from "../../src/engine/jobs/build-profile.job.js";
import type { EngineMessage, EngineMessageOf } from "../../src/engine/messages.js";
import { previewConstants } from "../../src/engine/preview/constants.js";
import { changeTracking } from "../../src/engine/profile/change-tracking.js";
import { profileConstants } from "../../src/engine/profile/constants.js";
import { keywordsWithoutRoom } from "../../src/engine/profile/keyword-room.js";
import { rememberRejected } from "../../src/engine/rejected-searches.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import { sendTargetingChange } from "../../src/engine/targeting/send-change.js";
import { env } from "../../src/env.js";
import { failNextSend, sentJobs } from "../helpers/cloudflare-workers.js";
import {
  acmePlan,
  acmeProfile,
  answerBrands,
  answerModel,
  deliverBuildJobs,
  deliverJobs,
  modelInput,
  vendorFailure,
} from "../helpers/engine-profile.js";
import { memorySource, resetEngine, seedReadySubscriber } from "../helpers/engine-source.js";
import { installFetchRoutes, routeFetch } from "../helpers/fetch-routes.js";
import { completion, CompletionRequestSchema, COMPLETIONS_URL } from "../helpers/openrouter.js";
import {
  endWhenStartedAgo,
  previewTimes,
  seedUnpaid,
  subscribePaying,
} from "../helpers/preview.js";

type Competitor = Product["competitors"][number];

const PEOPLE_URL = "https://treg.to/call/contactout.people.search";
const { sources } = memorySource();
const { searchMix, trackingLimits } = profileConstants;

const TARGETS = {
  targetCompanySizes: ["51-200", "10001+"],
  targetIndustries: ["Software", "Legal"],
  targetLocations: ["North America", "Germany"],
  targetTitles: ["Head of Sales"],
};
const EVENT_PLAN = {
  titles: ["Buyer"],
  industries: ["Retail"],
  company_sizes: ["1_10"],
  locations: ["Portugal"],
  opening: "Sales Manager",
  funding_news: ["retail startup raises funding"],
};

function competitor(name: string, data: Partial<Competitor> = {}): Competitor {
  return {
    name,
    domain: `${name.toLowerCase()}.example`,
    linkedinUrl: `https://linkedin.com/company/${name.toLowerCase()}`,
    xHandle: null,
    ...data,
  };
}

function phrases(topic: string, count: number, kind = "asking") {
  return Array.from({ length: count }, (_, index) => ({
    phrase: `${topic} story ${String(index)}`,
    kind,
  }));
}

function widePlan(topic = "planned") {
  return {
    reddit: phrases(topic, 20),
    x: phrases(topic, 20),
    linkedin: phrases(topic, 20),
    web: phrases(topic, 20, "launch"),
  };
}

function keywords(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `chosen keyword ${String(index)}`);
}

async function productOf(id: string): Promise<Product> {
  const product = await repositories.product.findById(id);
  assert.ok(product !== null);

  return product;
}

async function change({ id }: Product, data: Prisma.ProductUncheckedUpdateInput): Promise<Product> {
  await prisma.product.update({ where: { id }, data });
  return productOf(id);
}

async function customer(data: Prisma.ProductUncheckedUpdateInput = {}): Promise<Product> {
  const { id } = await seedReadySubscriber("targeted");
  return change(await productOf(id), data);
}

async function onboardingCustomer(
  data: Partial<Prisma.ProductUncheckedCreateInput>,
): Promise<Product> {
  const product = await seedUnpaid({ onboardingStep: "payment", ...data });
  await subscribePaying(product.organizationId);

  return product;
}

async function build({ id: productId }: Product): Promise<unknown[]> {
  await prisma.product.update({ where: { id: productId }, data: { status: "building" } });
  sentJobs.push({ type: "profile.build", productId });

  return deliverBuildJobs({
    "profile.build": async () => (message) => buildProfileJob(message, sources),
  });
}

async function planRequests(product: Product): Promise<Request[]> {
  const requests = answerModel({}, acmePlan);
  await build(product);

  return requests;
}

async function searchesOf({ id }: Product) {
  const subscriptions = await repositories.productQuery.listByProductId(id);
  return subscriptions.filter(({ droppedAt }) => droppedAt === null);
}

async function phrasesOf(product: Product, origin?: ProductQueryOrigin) {
  const searches = await searchesOf(product);
  const found = searches.flatMap(({ origin: from, query: { source, spec } }) =>
    spec.type === "phrase" && (origin === undefined || from === origin)
      ? [{ phrase: spec.phrase, source }]
      : [],
  );

  return Object.fromEntries(
    [...Map.groupBy(found, ({ source }) => source)].map(([source, items]) => [
      source,
      items.map(({ phrase }) => phrase).toSorted(),
    ]),
  );
}

async function watchedCompetitors(product: Product): Promise<string[]> {
  const searches = await searchesOf(product);

  return searches
    .flatMap(({ query: { spec } }) => {
      switch (spec.type) {
        case "competitor":
          return [spec.linkedinUrl];
        case "followers":
          return [`@${spec.xHandle}`];
        default:
          return [];
      }
    })
    .toSorted();
}

function countsOf(found: Record<string, string[]>): Record<string, number> {
  return Object.fromEntries(Object.entries(found).map(([source, { length }]) => [source, length]));
}

function takeChange(): EngineMessageOf<"targeting.apply"> {
  const [message, ...more] = sentJobs.splice(0).filter((job) => job.type === "targeting.apply");
  assert.ok(message !== undefined && more.length === 0);

  return message;
}

async function save(before: Product, data: Prisma.ProductUncheckedUpdateInput): Promise<Product> {
  sentJobs.length = 0;
  const after = await change(before, data);
  await sendTargetingChange(before, after);

  return after;
}

async function saveAndApply(
  before: Product,
  data: Prisma.ProductUncheckedUpdateInput,
): Promise<Product> {
  const after = await save(before, data);
  await applyTargetingJob(takeChange(), sources);

  return after;
}

async function subscribedAMinuteAgo(): Promise<void> {
  const subscribedAt = new Date(Date.now() - time.ONE_MINUTE);
  await prisma.productQuery.updateMany({ data: { subscribedAt } });
}

function answerEvents(plan: object = EVENT_PLAN): void {
  routeFetch(COMPLETIONS_URL, async () => completion(plan, { total_tokens: 900, cost: 0.1 }));
}

beforeEach(async () => {
  env.CONTEXT_DEV_API_KEY = "context-test-key";
  env.OPENROUTER_API_KEY = "openrouter-test-key";
  env.TREG_TOKEN = "treg-test-token";
  installFetchRoutes();
  await resetEngine();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("a search plan with targeting on D1 (integration)", () => {
  it("tells the planner whom the founder looks for, with the filled lists alone", async () => {
    const product = await onboardingCustomer(TARGETS);
    const [request] = await planRequests(product);

    const { messages } = CompletionRequestSchema.parse(await request?.clone().json());
    const { targets } = z.looseObject({ targets: z.unknown() }).parse(await modelInput(request));
    expect(targets).toEqual({
      titles: ["Head of Sales"],
      industries: ["Software", "Legal"],
      locations: ["North America", "Germany"],
      company_sizes: ["51-200", "10001+"],
    });
    expect(messages[0].content).toContain(`"targets" is whom the founder looks for`);
    expect(messages[0].content).toContain("another language than English");
  });

  it("searches every keyword a customer chose as well as the whole plan, and never replaces it", async () => {
    const product = await onboardingCustomer({ keywords: keywords(2) });
    answerModel({}, widePlan());

    await expect(build(product)).resolves.toEqual(["acknowledged"]);

    const chosen = { linkedin: keywords(2), reddit: keywords(2), x: keywords(2) };
    await expect(phrasesOf(product, "keyword")).resolves.toEqual(chosen);
    const { linkedin, reddit, web, x } = searchMix;
    expect(countsOf(await phrasesOf(product, "planned"))).toEqual({ linkedin, reddit, web, x });
    const chosenIds = (await searchesOf(product)).flatMap(({ origin, queryId }) =>
      origin === "keyword" ? [queryId] : [],
    );
    const [round] = sentJobs.filter((job) => job.type === "searches.extend");
    expect(round?.queryIds).toHaveLength(reddit + x + linkedin);
    expect(round?.queryIds.filter((id) => chosenIds.includes(id))).toEqual([]);
  });

  it("stays within the limit of each source, however many keywords there are", async () => {
    const product = await onboardingCustomer({ keywords: keywords(20) });
    answerModel({}, widePlan());

    await build(product);

    const { linkedin, reddit, x } = trackingLimits;
    expect(countsOf(await phrasesOf(product))).toEqual({
      linkedin,
      reddit,
      web: searchMix.web,
      x,
    });
  });

  it("gives keywords at most half of the places of a preview, which stays as small as before", async () => {
    const chosen = { keywords: keywords(5), trackedEvents: ["job_change", "job_opening"] };
    const product = await seedUnpaid({
      onboardingStep: "address",
      previewEndsAt: previewTimes.searching(),
      ...TARGETS,
      ...chosen,
    } as const);
    const requests = answerModel({}, widePlan());

    await expect(build(product)).resolves.toEqual(["acknowledged"]);

    const { linkedin, reddit, x } = previewConstants.searchMix;
    expect(countsOf(await phrasesOf(product, "keyword"))).toEqual({ linkedin: 1, reddit: 2, x: 2 });
    expect(countsOf(await phrasesOf(product))).toEqual({ linkedin, reddit, x });
    expect((await searchesOf(product)).every(({ query }) => query.spec.type === "phrase")).toBe(
      true,
    );
    expect(requests).toHaveLength(1);
    expect(sentJobs.filter(({ type }) => type !== "query.poll")).toEqual([]);
  });

  it("skips a keyword that has no word to search for", async () => {
    const product = await onboardingCustomer({ keywords: ["--", "late invoices"] });
    answerModel({}, acmePlan);

    await expect(build(product)).resolves.toEqual(["acknowledged"]);

    await expect(phrasesOf(product, "keyword")).resolves.toEqual({
      linkedin: ["late invoices"],
      reddit: ["late invoices"],
      x: ["late invoices"],
    });
  });

  it("starts nothing for a build that was started again before it searches", async () => {
    const product = await onboardingCustomer({ keywords: keywords(1) });
    const requests = answerModel({}, acmePlan);
    const list = repositories.productQuery.listByProductId.bind(repositories.productQuery);
    vi.spyOn(repositories.productQuery, "listByProductId").mockImplementationOnce(async (id) => {
      await change(product, { updatedAt: new Date(Date.now() + time.ONE_MINUTE) });
      return list(id);
    });

    await expect(build(product)).resolves.toEqual(["acknowledged"]);

    expect(requests).toEqual([]);
    await expect(searchesOf(product)).resolves.toEqual([]);
    await expect(productOf(product.id)).resolves.toMatchObject({ status: "building" });
  });

  it("starts no keyword search once the time of a preview is over", async () => {
    const { leastSearchMs, searchMs } = previewConstants;
    const product = await seedUnpaid({
      keywords: keywords(2),
      onboardingStep: "address",
      previewEndsAt: endWhenStartedAgo(searchMs - leastSearchMs),
    });
    const requests = answerModel({}, widePlan());

    await build(product);

    await expect(searchesOf(product)).resolves.toEqual([]);
    expect(requests).toEqual([]);
  });

  it("adds the rest of the keywords and the full plan once the organization pays", async () => {
    const product = await seedUnpaid({
      keywords: keywords(3),
      onboardingStep: "address",
      previewEndsAt: previewTimes.searching(),
    });
    answerModel({}, widePlan());
    await build(product);
    await subscribePaying(product.organizationId);

    await build(product);

    const all = { linkedin: keywords(3), reddit: keywords(3), x: keywords(3) };
    await expect(phrasesOf(product, "keyword")).resolves.toEqual(all);
    const { linkedin, reddit, web, x } = searchMix;
    expect(countsOf(await phrasesOf(product, "planned"))).toEqual({ linkedin, reddit, web, x });
  });
});

describe("the competitors a founder chose on D1 (integration)", () => {
  it("watches all of them, up to the limit, once the organization pays", async () => {
    const names = ["Rival", "Twin", "Lark", "Tern", "Wren"];
    const product = await onboardingCustomer({
      competitors: names.map((name) => competitor(name, { xHandle: name.toLowerCase() })),
    });
    answerModel({}, acmePlan);

    await build(product);

    await expect(watchedCompetitors(product)).resolves.toHaveLength(2 * names.length);
  });

  it("finds the pages of those without one, and leaves an unknown one as it is", async () => {
    const lost = { linkedinUrl: null, xHandle: null };
    const competitors = [
      competitor("Rival", lost),
      competitor("Twin, Inc.", { ...lost, domain: null }),
      competitor("Unknown", lost),
      competitor("Nameless", { ...lost, domain: null }),
      competitor("Lark"),
      competitor("Lark Labs", { ...lost, domain: "larklabs.example" }),
    ];
    const product = await onboardingCustomer({ competitors });
    const asked: unknown[] = [];
    const pages: Record<string, object> = {
      "rival.example": { linkedin: "https://linkedin.com/company/rival" },
      "twin.example": { x: "https://x.com/twin" },
      "larklabs.example": { linkedin: "https://linkedin.com/company/lark" },
    };
    routeFetch("https://api.context.dev/v1/brand", async (request) => {
      const lookup = z
        .looseObject({ domain: z.string().optional(), name: z.string().optional() })
        .parse(await request.json());
      asked.push(lookup.domain ?? lookup.name);
      const domain = lookup.domain ?? (lookup.name === "Twin, Inc." ? "twin.example" : undefined);
      const socials = pages[domain ?? ""];

      return socials === undefined
        ? vendorFailure(httpStatus.NOT_FOUND, "WEBSITE_NOT_FOUND")
        : Response.json({ partial: false, brand: { domain, name: "Twin", socials } });
    });
    answerModel({}, acmePlan);

    await expect(build(product)).resolves.toEqual(["acknowledged"]);

    const [rival, twin, ...others] = competitors;
    await expect(productOf(product.id)).resolves.toMatchObject({
      status: "ready",
      competitors: [
        { ...rival, linkedinUrl: "https://linkedin.com/company/rival" },
        { ...twin, domain: "twin.example", xHandle: "twin" },
        ...others,
      ],
    });
    await expect(watchedCompetitors(product)).resolves.toEqual([
      "@twin",
      "https://linkedin.com/company/lark",
      "https://linkedin.com/company/rival",
    ]);
    expect(asked.toSorted()).toEqual([
      "Nameless",
      "Twin, Inc.",
      "larklabs.example",
      "rival.example",
      "twin.example",
      "unknown.example",
    ]);
  });

  it("never takes the product's own website for a competitor", async () => {
    const own = competitor("Own", { domain: "own.example", linkedinUrl: null });
    const product = await onboardingCustomer({ competitors: [own], url: "https://own.example" });
    const domains = answerBrands({});
    answerModel({}, acmePlan);

    await build(product);

    expect(domains).toEqual([]);
    await expect(productOf(product.id)).resolves.toMatchObject({ competitors: [own] });
  });

  it("stops the build when the product is started again during the lookup", async () => {
    const product = await onboardingCustomer({
      competitors: [competitor("Rival", { linkedinUrl: null })],
    });
    const requests = answerModel({}, acmePlan);
    answerBrands({
      "rival.example": async () => {
        await change(product, { updatedAt: new Date(Date.now() + time.ONE_MINUTE) });
        return { socials: { linkedin: "https://linkedin.com/company/rival" } };
      },
    });

    await expect(build(product)).resolves.toEqual(["acknowledged"]);

    expect(requests).toEqual([]);
    await expect(productOf(product.id)).resolves.toMatchObject({
      status: "building",
      competitors: [{ linkedinUrl: null }],
    });
  });

  it("looks nothing up again for competitors the build itself has just found", async () => {
    const product = await onboardingCustomer({ competitors: [], offer: "" });
    const domains = answerBrands({ "rival.example": {} });
    routeFetch("https://api.context.dev/v1/web/scrape", async () =>
      Response.json({ markdown: { requested: true, success: true, data: "# Acme" } }),
    );
    answerModel(acmeProfile);
    await change(product, { description: "Acme reminds late payers of design studios." });

    await build(product);

    expect(domains.filter((domain) => domain === "rival.example")).toHaveLength(1);
  });
});

describe("the searches for people and jobs with targeting on D1 (integration)", () => {
  it("carry the chosen titles, industries, sizes and places in the vendor's words", async () => {
    answerEvents();
    const product = await customer({
      ...TARGETS,
      trackedEvents: ["job_change", "decision_maker", "job_opening"],
    });

    await deliverJobs([{ type: "events.plan", productId: product.id }]);

    const filters = {
      companySizes: ["51_200", "10001"],
      industries: [
        "Law Practice",
        "Legal Services",
        "Software Development",
        "Technology, Information and Internet",
      ],
      locations: ["United States", "Germany", "Canada"],
    };
    const specs = (await searchesOf(product)).map(({ query: { spec } }) => spec);
    expect(specs).toHaveLength(3);
    expect(specs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ event: "job_change", titles: ["head of sales"], ...filters }),
        expect.objectContaining({ event: "decision_maker", titles: [], ...filters }),
        expect.objectContaining({
          type: "jobs",
          search: "sales manager",
          location: "United States",
        }),
      ]),
    );
  });

  it("asks the vendor for exactly that", async () => {
    answerEvents();
    const product = await customer({ ...TARGETS, trackedEvents: ["job_change"] });
    await deliverJobs([{ type: "events.plan", productId: product.id }]);
    const bodies: unknown[] = [];
    routeFetch(PEOPLE_URL, async (request) => {
      bodies.push(await request.json());
      return Response.json({
        status_code: httpStatus.OK,
        metadata: { page: 1, page_size: 15, total_results: 0 },
        profiles: [],
      });
    });

    await deliverJobs(sentJobs.splice(0).filter(({ type }) => type === "query.poll"));

    expect(bodies).toMatchObject([
      {
        job_title: ["head of sales"],
        company_size: ["51_200", "10001"],
        industry: [
          "Law Practice",
          "Legal Services",
          "Software Development",
          "Technology, Information and Internet",
        ],
        location: ["United States", "Germany", "Canada"],
      },
    ]);
  });

  it("send no industry when the vendor has no name for a chosen one, and no title nobody can have", async () => {
    answerEvents();
    const product = await customer({
      targetIndustries: ["Software", "Energy and environment"],
      targetTitles: ["--"],
      trackedEvents: ["job_change"],
    });

    await deliverJobs([{ type: "events.plan", productId: product.id }]);

    expect((await searchesOf(product)).map(({ query: { spec } }) => spec)).toMatchObject([
      { industries: [], titles: ["buyer"], companySizes: ["1_10"], locations: ["Portugal"] },
    ]);
  });

  it("plans again when the targeting changes while the model is planning", async () => {
    const product = await customer({ ...TARGETS, trackedEvents: ["job_change"] });
    routeFetch(COMPLETIONS_URL, async () => {
      await change(product, { targetTitles: ["Store owner"] });
      return completion(EVENT_PLAN, { total_tokens: 900, cost: 0.1 });
    });
    const message = { type: "events.plan", productId: product.id } as const;

    await deliverJobs([message]);

    await expect(searchesOf(product)).resolves.toEqual([]);
    expect(sentJobs).toEqual([message]);
    await deliverJobs(sentJobs.splice(0));
    expect((await searchesOf(product)).map(({ query: { spec } }) => spec)).toMatchObject([
      { titles: ["store owner"] },
    ]);
  });

  it("start nothing for a product that is paused while the model is planning", async () => {
    const product = await customer({ ...TARGETS, trackedEvents: ["job_change"] });
    routeFetch(COMPLETIONS_URL, async () => {
      await change(product, { status: "paused" });
      return completion(EVENT_PLAN, { total_tokens: 900, cost: 0.1 });
    });

    await deliverJobs([{ type: "events.plan", productId: product.id }]);

    await expect(searchesOf(product)).resolves.toEqual([]);
    expect(sentJobs).toEqual([]);
  });

  it("plans again when the targeting changes while the searches are being stored", async () => {
    answerEvents();
    const product = await customer({ ...TARGETS, trackedEvents: ["job_change"] });
    const subscribe = repositories.productQuery.subscribe.bind(repositories.productQuery);
    vi.spyOn(repositories.productQuery, "subscribe").mockImplementationOnce(async (...input) => {
      await change(product, { targetTitles: ["Store owner"] });
      return subscribe(...input);
    });
    const message = { type: "events.plan", productId: product.id } as const;

    await deliverJobs([message]);

    await expect(searchesOf(product)).resolves.toEqual([]);
    expect(sentJobs).toContainEqual(message);
  });
});

describe("a changed targeting of a customer on D1 (integration)", () => {
  async function watching(data: Prisma.ProductUncheckedUpdateInput): Promise<Product> {
    const product = await customer(data);
    await subscribe(product, "assistant phrase", "keyword");
    await subscribe(product, "planned phrase", "planned");

    return product;
  }

  async function subscribe(
    product: Product,
    phrase: string,
    origin: ProductQueryOrigin,
    source: SignalSource = "reddit",
  ) {
    return subscribeProduct(
      { product, source, kind: "asking", spec: { type: "phrase", phrase }, origin },
      new Date(Date.now() - time.ONE_MINUTE),
      sources,
    );
  }

  async function withoutRoom({ id }: Product) {
    const product = await repositories.product.findById(id);
    assert.ok(product !== null);

    return keywordsWithoutRoom(product, await repositories.productQuery.listByProductId(id));
  }

  async function dropForRejections(product: Product, phrase: string, source: SignalSource) {
    const search = (await searchesOf(product)).find(
      ({ query }) =>
        query.source === source && query.spec.type === "phrase" && query.spec.phrase === phrase,
    );
    assert.ok(search !== undefined);
    const target = { productId: product.id, queryId: search.queryId };
    const droppedAt = new Date();
    await rememberRejected({ ...target, droppedAt });
    await repositories.productQuery.drop({ ...target, now: droppedAt });
  }

  it("changes the keyword searches by the difference, and leaves every other search", async () => {
    const start = await watching({ keywords: [] });
    const product = await saveAndApply(start, { keywords: ["kept keyword", "removed keyword"] });
    await subscribedAMinuteAgo();

    await saveAndApply(product, { keywords: ["kept keyword", "added keyword"] });

    await expect(phrasesOf(product)).resolves.toEqual({
      linkedin: ["added keyword", "kept keyword"],
      reddit: ["added keyword", "assistant phrase", "kept keyword", "planned phrase"],
      x: ["added keyword", "kept keyword"],
    });
    expect(sentJobs.filter(({ type }) => type !== "query.poll")).toEqual([]);
  });

  it("gives a keyword its place on a source as soon as one is free there", async () => {
    const chosen = keywords(10);
    const [first, second] = [chosen.slice(0, 5), chosen.slice(5)];
    const start = await customer({ keywords: [] });

    for (const { phrase } of phrases("planned", trackingLimits.linkedin - first.length)) {
      await subscribe(start, phrase, "planned", "linkedin");
    }

    const some = await saveAndApply(start, { keywords: first });
    await expect(withoutRoom(some)).resolves.toEqual([]);
    const full = await save(some, { keywords: chosen });
    const waiting = second.map((keyword) => ({ keyword, sources: ["linkedin"] }));
    await expect(withoutRoom(full)).resolves.toEqual(waiting);
    await applyTargetingJob(takeChange(), sources);
    await expect(withoutRoom(full)).resolves.toEqual(waiting);
    await expect(phrasesOf(start, "keyword")).resolves.toEqual({
      linkedin: first,
      reddit: chosen,
      x: chosen,
    });
    await subscribedAMinuteAgo();

    await saveAndApply(full, { keywords: second });

    await expect(phrasesOf(start, "keyword")).resolves.toEqual({
      linkedin: second,
      reddit: second,
      x: second,
    });
    await expect(phrasesOf(start, "planned")).resolves.toMatchObject({
      linkedin: { length: trackingLimits.linkedin - first.length },
    });
    await expect(withoutRoom(full)).resolves.toEqual([]);
  });

  it("does not bring back a keyword search whose leads were rejected, on any other change", async () => {
    const start = await customer({ keywords: [], offer: "Invoices that chase themselves" });
    const product = await saveAndApply(start, { keywords: ["my keyword"] });
    await subscribedAMinuteAgo();
    await dropForRejections(product, "my keyword", "reddit");

    const changed = await saveAndApply(product, { keywords: ["my keyword", "other keyword"] });

    const others = {
      linkedin: ["my keyword", "other keyword"],
      x: ["my keyword", "other keyword"],
    };
    await expect(phrasesOf(product)).resolves.toEqual({ ...others, reddit: ["other keyword"] });

    answerModel({}, widePlan());
    await expect(build(changed)).resolves.toEqual(["acknowledged"]);
    await expect(phrasesOf(product, "planned")).resolves.not.toEqual({});
    await expect(phrasesOf(product, "keyword")).resolves.toEqual({
      ...others,
      reddit: ["other keyword"],
    });
  });

  it("does not bring it back when the message that added it is delivered again", async () => {
    const product = await customer({ keywords: [] });
    await save(product, { keywords: ["my keyword"] });
    const added = takeChange();
    await applyTargetingJob(added, sources);
    await dropForRejections(product, "my keyword", "reddit");

    await applyTargetingJob(added, sources);

    await expect(phrasesOf(product)).resolves.toEqual({
      linkedin: ["my keyword"],
      x: ["my keyword"],
    });
  });

  it("keeps a keyword stopped that was stopped through the assistant, also where it had no place", async () => {
    const start = await customer({ keywords: [] });
    const planned = phrases("planned", trackingLimits.linkedin).map(({ phrase }) => phrase);

    for (const phrase of planned) {
      await subscribe(start, phrase, "planned", "linkedin");
    }

    const product = await saveAndApply(start, { keywords: ["my keyword", "other keyword"] });
    await changeTracking(product, {
      addCompetitors: [],
      addPhrases: [],
      removeCompetitors: [],
      removePhrases: ["my keyword", ...planned.slice(0, 3)],
    });
    await subscribedAMinuteAgo();

    await saveAndApply(product, { keywords: ["my keyword", "other keyword", "third keyword"] });

    const kept = ["other keyword", "third keyword"];
    await expect(phrasesOf(product, "keyword")).resolves.toEqual({
      linkedin: kept,
      reddit: kept,
      x: kept,
    });
  });

  it("brings it back once the founder chooses the keyword again", async () => {
    const start = await customer({ keywords: [] });
    const product = await saveAndApply(start, { keywords: ["my keyword"] });
    await subscribedAMinuteAgo();
    await dropForRejections(product, "my keyword", "reddit");
    const without = await saveAndApply(product, { keywords: [] });
    await expect(phrasesOf(product)).resolves.toEqual({});

    await saveAndApply(without, { keywords: ["my keyword"] });

    await expect(phrasesOf(product)).resolves.toEqual({
      linkedin: ["my keyword"],
      reddit: ["my keyword"],
      x: ["my keyword"],
    });
  });

  describe("a keyword removed and added again while a source is full", () => {
    const PLANNED = phrases("planned", trackingLimits.linkedin).map(({ phrase }) => phrase);
    const LAST = PLANNED.slice(-1);

    async function addedAgain(): Promise<Product> {
      const start = await customer({ keywords: [] });

      for (const phrase of PLANNED.slice(0, -1)) {
        await subscribe(start, phrase, "planned", "linkedin");
      }

      const added = await saveAndApply(start, { keywords: ["my keyword"] });
      await expect(phrasesOf(added, "keyword")).resolves.toHaveProperty("linkedin");
      await subscribedAMinuteAgo();
      const removed = await saveAndApply(added, { keywords: [] });
      await subscribe(start, LAST[0] ?? "", "planned", "linkedin");

      return saveAndApply(removed, { keywords: ["my keyword"] });
    }

    async function stop(product: Product, removePhrases: string[]): Promise<void> {
      await changeTracking(product, {
        addCompetitors: [],
        addPhrases: [],
        removeCompetitors: [],
        removePhrases,
      });
    }

    it("is named as waiting there, and starts once there is room", async () => {
      const product = await addedAgain();

      await expect(phrasesOf(product, "keyword")).resolves.toEqual({
        reddit: ["my keyword"],
        x: ["my keyword"],
      });
      await expect(withoutRoom(product)).resolves.toEqual([
        { keyword: "my keyword", sources: ["linkedin"] },
      ]);

      await stop(product, LAST);
      await saveAndApply(product, { exclusions: ["agencies"], targetTitles: ["Store owner"] });

      await expect(phrasesOf(product, "keyword")).resolves.toEqual({
        linkedin: ["my keyword"],
        reddit: ["my keyword"],
        x: ["my keyword"],
      });
      await expect(withoutRoom(product)).resolves.toEqual([]);
    });

    it("stays stopped there too once it is stopped through the assistant", async () => {
      const product = await addedAgain();

      await stop(product, ["my keyword", ...LAST]);
      await saveAndApply(product, { targetTitles: ["Store owner"] });

      await expect(phrasesOf(product, "keyword")).resolves.toEqual({});
      await expect(withoutRoom(product)).resolves.toEqual([]);
    });
  });

  it("watches added competitors, stops removed ones, and watches one that comes back", async () => {
    const [rival, twin] = [competitor("Rival"), competitor("Twin", { xHandle: "Twin" })];
    const product = await watching({ competitors: [rival] });
    const start = await saveAndApply(await change(product, { competitors: [] }), {
      competitors: [rival],
    });

    const swapped = await saveAndApply(start, { competitors: [twin] });
    await expect(watchedCompetitors(product)).resolves.toEqual([
      "@twin",
      "https://linkedin.com/company/twin",
    ]);

    const both = await saveAndApply(swapped, { competitors: [twin, rival] });
    const movedPage = "https://linkedin.com/company/rival-labs";
    const moved = await saveAndApply(both, {
      competitors: [twin, { ...rival, linkedinUrl: movedPage }],
    });
    await expect(watchedCompetitors(product)).resolves.toEqual(
      ["@twin", movedPage, "https://linkedin.com/company/twin"].toSorted(),
    );

    await saveAndApply(moved, { competitors: [twin, rival] });
    await expect(watchedCompetitors(product)).resolves.toEqual([
      "@twin",
      "https://linkedin.com/company/rival",
      "https://linkedin.com/company/twin",
    ]);
  });

  it("replaces the searches for buying events by those for the new targets, and deletes no lead", async () => {
    answerEvents();
    const product = await watching({
      ...TARGETS,
      trackedEvents: ["job_change", "funding"],
    });
    await deliverJobs([{ type: "events.plan", productId: product.id }]);
    await subscribedAMinuteAgo();
    const before = await searchesOf(product);
    const lead = { messages: {}, organizationId: product.organizationId, topScore: 80 };
    await prisma.lead.createMany({
      data: [
        { ...lead, personKey: "ready", productId: product.id, status: "ready" },
        { ...lead, personKey: "waiting", productId: product.id },
      ],
    });
    answerEvents({ ...EVENT_PLAN, funding_news: ["legal startup raises funding"] });

    await saveAndApply(product, { targetTitles: ["Store owner"] });

    expect(sentJobs.filter(({ type }) => type !== "query.poll")).toEqual([
      { type: "events.plan", productId: product.id },
    ]);
    await expect(phrasesOf(product)).resolves.toEqual({
      reddit: ["assistant phrase", "planned phrase"],
    });
    await deliverJobs(sentJobs.splice(0).filter(({ type }) => type === "events.plan"));
    expect(before).toHaveLength(4);
    expect((await searchesOf(product)).map(({ query: { spec } }) => spec)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "people", titles: ["store owner"] }),
        { type: "phrase", phrase: "legal startup raises funding" },
      ]),
    );
    await expect(searchesOf(product)).resolves.toHaveLength(4);
    await expect(prisma.lead.count({ where: { productId: product.id } })).resolves.toBe(2);
  });

  it("keeps the web news of a product that never chose its events", async () => {
    const product = await customer({ ...TARGETS, trackedEvents: undefined });
    await subscribeProduct(
      { product, source: "web", kind: "funding", spec: { type: "phrase", phrase: "studio funds" } },
      new Date(Date.now() - time.ONE_MINUTE),
      sources,
    );

    await saveAndApply(product, { targetTitles: ["Store owner"] });

    await expect(phrasesOf(product)).resolves.toEqual({ web: ["studio funds"] });
  });

  it("does no harm when its message is delivered again, also after a later change", async () => {
    const [rival, twin] = [competitor("Rival"), competitor("Twin")];
    const product = await watching({ competitors: [], keywords: [] });
    const first = await save(product, { competitors: [rival], keywords: ["first keyword"] });
    const added = takeChange();
    await applyTargetingJob(added, sources);
    await subscribedAMinuteAgo();
    await saveAndApply(first, { competitors: [twin], keywords: ["second keyword"] });
    const state = {
      competitors: await watchedCompetitors(product),
      found: await phrasesOf(product),
    };

    await applyTargetingJob(added, sources);
    await Promise.all([applyTargetingJob(added, sources), applyTargetingJob(added, sources)]);

    expect(state.competitors).toEqual(["https://linkedin.com/company/twin"]);
    expect(state.found).toMatchObject({ x: ["second keyword"] });
    await expect(watchedCompetitors(product)).resolves.toEqual(state.competitors);
    await expect(phrasesOf(product)).resolves.toEqual(state.found);
  });

  it("stops what is taken back while it is being added", async () => {
    const product = await watching({ competitors: [], keywords: [] });
    const added = { competitors: [competitor("Rival")], keywords: ["my keyword"] };
    const after = await save(product, added);
    const message = takeChange();
    const subscribe = repositories.productQuery.subscribe.bind(repositories.productQuery);
    vi.spyOn(repositories.productQuery, "subscribe").mockImplementationOnce(async (...input) => {
      await saveAndApply(after, { competitors: [], keywords: [] });
      return subscribe(...input);
    });

    await applyTargetingJob(message, sources);

    await expect(watchedCompetitors(product)).resolves.toEqual([]);
    await expect(phrasesOf(product)).resolves.toEqual({
      reddit: ["assistant phrase", "planned phrase"],
    });
  });

  it("keeps a search that was added again after the removal it is told about", async () => {
    const product = await watching({
      competitors: [competitor("Rival")],
      keywords: ["my keyword"],
    });
    const removed = await save(product, { competitors: [], keywords: [] });
    const removal = takeChange();
    await saveAndApply(removed, { competitors: product.competitors, keywords: ["my keyword"] });

    await applyTargetingJob(removal, sources);

    await expect(watchedCompetitors(product)).resolves.toEqual([
      "https://linkedin.com/company/rival",
    ]);
    await expect(phrasesOf(product)).resolves.toMatchObject({ x: ["my keyword"] });
  });

  it.each<[string, Prisma.ProductUncheckedUpdateInput]>([
    ["nothing about whom to look for", { voice: "Another voice" }],
    ["an exclusion without any targets", { exclusions: ["agencies"] }],
    ["the name of a competitor", { competitors: [competitor("Rival", { name: "Rival Labs" })] }],
  ])("sends no message for %s", async (_what, data) => {
    const product = await customer({ competitors: [competitor("Rival")] });

    await save(product, data);

    expect(sentJobs).toEqual([]);
  });

  it("sends no message during onboarding, and starts nothing for an organization that stopped paying", async () => {
    const product = await seedUnpaid({ onboardingStep: "payment" });
    await save(product, { ...TARGETS, keywords: ["my keyword"] });
    expect(sentJobs).toEqual([]);

    const former = await seedUnpaid();
    await save(former, { ...TARGETS, keywords: ["my keyword"] });
    const messages: EngineMessage[] = sentJobs.splice(0);
    expect(messages.map(({ type }) => type)).toEqual(["targeting.apply", "searches.replan"]);
    await expect(deliverJobs(messages)).resolves.toEqual(["acknowledged", "acknowledged"]);
    await expect(searchesOf(former)).resolves.toEqual([]);
    expect(sentJobs).toEqual([]);
  });

  it("takes the change back when its message cannot be queued", async () => {
    const product = await customer({
      ...TARGETS,
      keywords: ["my keyword"],
      offer: "Old offer",
    });
    const failure = new Error("Queue is down");
    const after = await change(product, { keywords: [], offer: "New offer", targetTitles: [] });
    failNextSend(failure);

    await expect(sendTargetingChange(product, after)).rejects.toThrow(failure);

    await expect(productOf(product.id)).resolves.toMatchObject({
      keywords: ["my keyword"],
      offer: "Old offer",
      targetTitles: ["Head of Sales"],
    });
  });
});
