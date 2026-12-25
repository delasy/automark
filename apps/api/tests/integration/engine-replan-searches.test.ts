import {
  type Prisma,
  prisma,
  type Product,
  type ProductQueryOrigin,
  repositories,
  type SignalSource,
} from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import fc from "fast-check";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { engineConstants } from "../../src/engine/constants.js";
import type { EngineMessage, EngineMessageOf } from "../../src/engine/messages.js";
import { resumePaidWork } from "../../src/engine/preview/resume-paid-work.js";
import { profileConstants } from "../../src/engine/profile/constants.js";
import { BUYER_SOURCES, competitorSearches } from "../../src/engine/profile/searches.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import { sendTargetingChange } from "../../src/engine/targeting/send-change.js";
import { env } from "../../src/env.js";
import { failNextSend, jobDelays, sentJobs } from "../helpers/cloudflare-workers.js";
import { seedLeads } from "../helpers/engine-leads.js";
import {
  acmeProfile,
  answerModel,
  deliverBuildJobs,
  deliverJobs,
  modelInput,
  questionsIn,
  takeJobs,
  vendorFailure,
} from "../helpers/engine-profile.js";
import { resetEngine, seedReadySubscriber } from "../helpers/engine-source.js";
import { installFetchRoutes } from "../helpers/fetch-routes.js";

const { mockReportError, mockReportMessage } = vi.hoisted(() => {
  process.env.CONTEXT_DEV_API_KEY = "context-test-key";
  return { mockReportError: vi.fn(), mockReportMessage: vi.fn() };
});

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
  reportMessage: mockReportMessage,
}));

type ReplanJob = EngineMessageOf<"searches.replan">;

interface SearchSeed {
  graded?: number;
  leads?: number;
  origin?: ProductQueryOrigin;
  source?: SignalSource;
}

const { dailyPlaces, sessionMs, waitForPlaceMs } = engineConstants.searchReplans;
const RETRIED = { retryAfterSeconds: 30 };
const NEW_CUSTOMER = { offer: acmeProfile.offer, icp: acmeProfile.ideal_customer };

const PlanInputSchema = z.object({
  profile: z.looseObject({ offer: z.string() }),
  room: z.record(z.string(), z.number()),
  targets: z.unknown().optional(),
});

let product: Product;

async function stored(): Promise<Product> {
  const found = await repositories.product.findById(product.id);
  assert.ok(found !== null);

  return found;
}

async function addSearch(
  phrase: string,
  { graded = 5, leads = 0, origin = "planned", source = "reddit" }: SearchSeed = {},
): Promise<string> {
  const { id: productId, organizationId } = product;
  const createdAt = new Date(Date.now() - time.ONE_HOUR);
  const { id: queryId } = await prisma.signalQuery.create({
    data: {
      fingerprint: `${source}:${randomUUID()}`,
      source,
      kind: source === "web" ? "launch" : "asking",
      spec: { type: "phrase", phrase },
      intervalMinutes: 180,
      nextRunAt: createdAt,
      lastRunAt: createdAt,
    },
  });
  await prisma.productQuery.create({
    data: {
      productId,
      queryId,
      organizationId,
      origin,
      gradedCount: graded,
      leadCount: leads,
      createdAt,
      subscribedAt: createdAt,
    },
  });

  return queryId;
}

async function watching(source?: SignalSource): Promise<string[]> {
  const subscriptions = await repositories.productQuery.listByProductId(product.id);

  return subscriptions
    .filter(
      ({ droppedAt, query }) =>
        droppedAt === null && (source === undefined || query.source === source),
    )
    .flatMap(({ query: { spec } }) => {
      const domains = "domain" in spec ? [spec.domain] : [];
      return spec.type === "phrase" ? [spec.phrase] : domains;
    })
    .toSorted();
}

function planOf(phrases: Partial<Record<SignalSource, string[]>>) {
  const searches = (source: SignalSource, kind: string) =>
    (phrases[source] ?? []).map((phrase) => ({ phrase, kind }));

  return {
    reddit: searches("reddit", "asking"),
    x: searches("x", "asking"),
    linkedin: searches("linkedin", "asking"),
    web: searches("web", "launch"),
  };
}

async function save(data: Prisma.ProductUncheckedUpdateInput): Promise<Product> {
  const before = await stored();
  await prisma.product.update({
    where: { id: product.id },
    data: { ...data, updatedAt: new Date(Math.max(Date.now(), before.updatedAt.getTime() + 1)) },
  });
  const after = await stored();
  await sendTargetingChange(before, after);

  return after;
}

function takeReplans(): ReplanJob[] {
  return sentJobs.splice(0).filter((job) => job.type === "searches.replan");
}

async function saveAndTake(data: Prisma.ProductUncheckedUpdateInput): Promise<ReplanJob> {
  sentJobs.length = 0;
  await save(data);
  const [message, ...more] = takeReplans();
  assert.ok(message !== undefined && more.length === 0);

  return message;
}

async function planInput(request: Request | undefined) {
  return PlanInputSchema.parse(await modelInput(request?.clone()));
}

async function pay(status: "active" | "canceled"): Promise<void> {
  const { organizationId } = product;
  await prisma.organizationSubscription.update({ where: { organizationId }, data: { status } });
}

async function leadsByStatus(): Promise<Record<string, number>> {
  const leads = await prisma.lead.findMany({ where: { productId: product.id } });
  return Object.fromEntries(
    [...Map.groupBy(leads, ({ status }) => status)].map(([status, { length }]) => [status, length]),
  );
}

beforeEach(async () => {
  mockReportError.mockClear();
  mockReportMessage.mockClear();
  env.CONTEXT_DEV_API_KEY = "context-test-key";
  env.OPENROUTER_API_KEY = "openrouter-test-key";
  installFetchRoutes();
  await resetEngine();
  const { id } = await seedReadySubscriber("replanned");
  await prisma.product.update({
    where: { id },
    data: { description: "Reminds late payers", offer: "Old offer", icp: "Old customer" },
  });
  const found = await repositories.product.findById(id);
  assert.ok(found !== null);
  product = found;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("the planned searches after a changed targeting, on D1 (integration)", () => {
  it("keeps every lead and all but the leadless planned searches when a product gets its first targets", async () => {
    const rival = {
      name: "Rival",
      domain: "rival.example",
      linkedinUrl: "https://linkedin.com/company/rival",
      xHandle: null,
    };
    await prisma.product.update({
      where: { id: product.id },
      data: { competitors: [rival], keywords: ["chosen keyword", "planned keyword"] },
    });
    await addSearch("few posts", { graded: 1 });
    await addSearch("many posts", { graded: 90 });
    await addSearch("on x", { source: "x" });
    await addSearch("on linkedin", { source: "linkedin" });
    const kept = ["with lead", "chosen keyword", "planned keyword", "assistant phrase", "news"];
    await addSearch("with lead", { leads: 1 });
    await addSearch("chosen keyword", { origin: "keyword" });
    await addSearch("planned keyword");
    await addSearch("assistant phrase", { origin: "keyword", source: "x" });
    await addSearch("news", { source: "web" });

    for (const search of competitorSearches(rival)) {
      await subscribeProduct({ ...search, product }, new Date(Date.now() - time.ONE_HOUR));
    }

    for (const status of ["ready", "contacted", "rejected"] as const) {
      await seedLeads(product, 13, status);
    }

    const planner = answerModel(
      {},
      planOf({ reddit: ["fresh first"], x: ["fresh post", "fresh spare"], web: ["fresh news"] }),
    );
    sentJobs.length = 0;

    await save({ targetTitles: ["Studio owner"], targetLocations: ["Germany"] });

    expect(sentJobs).toEqual([
      expect.objectContaining({ type: "targeting.apply", haveTargetsChanged: true }),
      {
        type: "searches.replan",
        productId: product.id,
        changedAt: (await stored()).updatedAt.toISOString(),
      },
    ]);
    expect(sentJobs.map((job) => jobDelays.get(job))).toEqual([0, sessionMs / time.ONE_SECOND]);
    const jobs = sentJobs.splice(0);

    for (const job of jobs) {
      await expect(deliverJobs([job])).resolves.toEqual(["acknowledged"]);
    }

    const onOtherSources = ["chosen keyword", "planned keyword"].flatMap((keyword) => [
      keyword,
      keyword,
    ]);

    await expect(watching()).resolves.toEqual(
      [
        ...kept,
        ...onOtherSources,
        rival.domain,
        "few posts",
        "on linkedin",
        "fresh first",
        "fresh post",
      ].toSorted(),
    );
    await expect(leadsByStatus()).resolves.toEqual({ ready: 13, contacted: 13, rejected: 13 });
    expect(planner).toHaveLength(1);
    await expect(planInput(planner[0])).resolves.toMatchObject({
      room: { reddit: 2, x: 1, linkedin: 1, web: 0 },
      targets: { titles: ["Studio owner"], locations: ["Germany"] },
    });
    const { changedAt } = z.object({ changedAt: z.string() }).parse(jobs[1]);
    await expect(
      prisma.productQuery.count({
        where: { origin: "planned", createdAt: { gte: new Date(changedAt) } },
      }),
    ).resolves.toBe(2);
  });

  it("plans once for all saves of a session, with the last of them", async () => {
    await addSearch("old one");
    const planner = answerModel({}, planOf({ reddit: ["fresh one"] }));

    await save({ targetTitles: ["Studio owner"] });
    await save({ targetTitles: ["Bookkeeper"] });
    const replans = takeReplans();

    expect(replans).toHaveLength(1);
    await deliverJobs(replans);
    expect(planner).toHaveLength(1);
    await expect(planInput(planner[0])).resolves.toMatchObject({
      targets: { titles: ["Bookkeeper"] },
    });
    await expect(watching()).resolves.toEqual(["fresh one"]);
  });

  it.each([
    ["the targets first", [{ targetTitles: ["Bookkeeper"] }, { description: "Books meetings" }]],
    ["the description first", [{ description: "Books meetings" }, { targetTitles: ["Owner"] }]],
  ])("plans once for a session with both kinds of change, %s", async (_case, saves) => {
    await addSearch("old one");
    await addSearch("old two");
    const requests = answerModel(acmeProfile, planOf({ reddit: ["fresh one"] }));

    for (const data of saves) {
      await save(data);
    }

    const replans = takeReplans();
    expect(replans).toHaveLength(1);
    await expect(deliverJobs(replans)).resolves.toEqual(["acknowledged"]);

    await expect(questionsIn(requests)).resolves.toEqual(["product_profile", "search_plan"]);
    await expect(stored()).resolves.toMatchObject(NEW_CUSTOMER);
    await expect(watching()).resolves.toHaveLength(2);
  });

  it.each<[string, Prisma.ProductUncheckedUpdateInput[], string[]]>([
    [
      "a description",
      [
        { targetTitles: ["Studio owner"] },
        { description: "Books meetings" },
        { description: "Pays invoices early" },
      ],
      ["product_profile", "search_plan", "product_profile", "search_plan"],
    ],
    [
      "targets",
      [
        { description: "Books meetings" },
        { targetTitles: ["Studio owner"] },
        { targetTitles: ["Bookkeeper"] },
      ],
      ["product_profile", "search_plan", "search_plan"],
    ],
  ])(
    "plans again for %s saved after the session that had both kinds of change",
    async (_case, [first = {}, second = {}, last = {}], questions) => {
      await addSearch("old one");
      const plans = [["first plan"], ["last plan"]];
      const requests = answerModel(acmeProfile, async () => planOf({ reddit: plans.shift() }));

      const session = await saveAndTake(first);
      await save(second);
      expect(takeReplans()).toEqual([]);
      await deliverJobs([session]);
      await expect(watching()).resolves.toEqual(["first plan"]);

      await deliverJobs([await saveAndTake(last)]);
      await expect(watching()).resolves.toEqual(["last plan"]);
      await expect(questionsIn(requests)).resolves.toEqual(questions);
    },
  );

  it("plans again for a save after an older message ran in the middle of a session", async () => {
    await addSearch("old one");
    const older = await saveAndTake({ targetTitles: ["Studio owner"] });
    answerModel({}, vendorFailure(httpStatus.SERVICE_UNAVAILABLE, "INTERNAL_ERROR"));
    await expect(deliverJobs([older])).resolves.toEqual([RETRIED]);

    const plans = [["first plan"], ["last plan"]];
    const planner = answerModel({}, async () => planOf({ reddit: plans.shift() }));
    const session = await saveAndTake({ targetTitles: ["Accountant"] });
    await deliverJobs([older]);
    await expect(watching()).resolves.toEqual(["first plan"]);

    const last = await saveAndTake({ targetTitles: ["Bookkeeper"] });
    await deliverJobs([session]);
    await deliverJobs([last]);
    await expect(watching()).resolves.toEqual(["last plan"]);
    expect(planner).toHaveLength(2);
    await expect(planInput(planner[1])).resolves.toMatchObject({
      targets: { titles: ["Bookkeeper"] },
    });
  });

  it("plans again for a save that comes while it plans, and does not use the outdated plan", async () => {
    await addSearch("old one");
    const planner = answerModel({}, async () => {
      if (planner.length === 1) {
        await save({ targetTitles: ["Bookkeeper"] });
        return planOf({ reddit: ["outdated one"] });
      }

      return planOf({ reddit: ["fresh one"] });
    });

    await deliverJobs([await saveAndTake({ targetTitles: ["Studio owner"] })]);
    await expect(watching()).resolves.toEqual(["old one"]);

    const again = takeReplans();
    expect(again).toHaveLength(1);
    await deliverJobs(again);
    await expect(watching()).resolves.toEqual(["fresh one"]);
    await expect(planInput(planner[1])).resolves.toMatchObject({
      targets: { titles: ["Bookkeeper"] },
    });
  });

  it("replaces what it has just added for a save that comes between two swaps", async () => {
    await addSearch("old one");
    await addSearch("old two");
    const plans = [
      ["outdated one", "outdated two"],
      ["fresh one", "fresh two"],
    ];
    answerModel({}, async () => planOf({ reddit: plans.shift() }));
    const message = await saveAndTake({ targetTitles: ["Studio owner"] });
    const drop = repositories.productQuery.drop.bind(repositories.productQuery);
    vi.spyOn(repositories.productQuery, "drop").mockImplementationOnce(async (...input) => {
      await save({ targetTitles: ["Bookkeeper"] });
      return drop(...input);
    });

    await deliverJobs([message]);
    await expect(watching()).resolves.toEqual(["outdated one", "outdated two"]);

    await deliverJobs(takeReplans());
    await expect(watching()).resolves.toEqual(["fresh one", "fresh two"]);
  });

  it("keeps a planned search that becomes a chosen keyword or finds a lead while it plans", async () => {
    await addSearch("late invoices");
    const { id: productId } = product;
    const queryId = await addSearch("lucky one");
    answerModel({}, async () => {
      await save({ keywords: ["late invoices"] });
      await repositories.productQuery.recordGrades({
        graded: 0,
        leads: 1,
        now: new Date(),
        productId,
        queryId,
      });
      return planOf({ reddit: ["fresh one", "fresh two"] });
    });

    await deliverJobs([await saveAndTake({ targetTitles: ["Studio owner"] })]);

    await expect(watching()).resolves.toEqual(
      expect.arrayContaining(["late invoices", "lucky one"]),
    );
  });

  it("runs one at a time when its message is delivered twice at once", async () => {
    await addSearch("old one");
    await addSearch("old two");
    const planner = answerModel({}, planOf({ reddit: ["fresh one"] }));
    const message = await saveAndTake({ targetTitles: ["Studio owner"] });

    await deliverJobs([message, message]);

    const waiting = takeReplans();
    expect(waiting).toEqual([message]);
    expect(waiting.map((job) => jobDelays.get(job))).toEqual([time.ONE_MINUTE / time.ONE_SECOND]);
    await deliverJobs(waiting);
    expect(planner).toHaveLength(1);
    await expect(watching()).resolves.toHaveLength(2);
  });
});

describe("a replan that cannot replace anything, on D1 (integration)", () => {
  it("drops nothing when the plan is empty, and asks nobody when there is nothing to replace", async () => {
    await addSearch("old one");
    const planner = answerModel({}, planOf({}));

    await deliverJobs([await saveAndTake({ targetTitles: ["Studio owner"] })]);
    await expect(watching()).resolves.toEqual(["old one"]);

    await prisma.productQuery.updateMany({ data: { leadCount: 1 } });
    await deliverJobs([await saveAndTake({ targetTitles: ["Bookkeeper"] })]);
    expect(planner).toHaveLength(1);
    await expect(watching()).resolves.toEqual(["old one"]);
  });

  it("drops nothing when the planner fails, and replaces when the queue tries again", async () => {
    await addSearch("old one");
    const message = await saveAndTake({ targetTitles: ["Studio owner"] });
    answerModel({}, vendorFailure(httpStatus.SERVICE_UNAVAILABLE, "INTERNAL_ERROR"));

    await expect(deliverJobs([message])).resolves.toEqual([RETRIED]);
    await expect(watching()).resolves.toEqual(["old one"]);

    answerModel({}, planOf({ reddit: ["fresh one"] }));
    await expect(deliverJobs([message])).resolves.toEqual(["acknowledged"]);
    await expect(watching()).resolves.toEqual(["fresh one"]);
  });

  it("reports a missing model key and changes nothing", async () => {
    env.OPENROUTER_API_KEY = undefined;
    await addSearch("old one");

    for (const data of [{ targetTitles: ["Studio owner"] }, { description: "Books meetings" }]) {
      await expect(deliverJobs([await saveAndTake(data)])).resolves.toEqual(["acknowledged"]);
    }

    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: { missing: ["OPENROUTER_API_KEY"] },
    });
    await expect(watching()).resolves.toEqual(["old one"]);
    await expect(stored()).resolves.toMatchObject({ offer: "Old offer", icp: "Old customer" });
  });

  it("waits for a build, and leaves a product alone that is not ready", async () => {
    await addSearch("old one");
    const planner = answerModel({}, planOf({ reddit: ["fresh one"] }));
    const message = await saveAndTake({ targetTitles: ["Studio owner"] });
    const { id } = product;
    await prisma.product.update({ where: { id }, data: { status: "building" } });

    await deliverJobs([message]);
    expect(sentJobs).toEqual([message]);
    expect(sentJobs.map((job) => jobDelays.get(job))).toEqual([sessionMs / time.ONE_SECOND]);

    const stalledAt = new Date(Date.now() - profileConstants.buildStalledAfterMs);
    const others: Prisma.ProductUncheckedUpdateInput[] = [
      { status: "building", updatedAt: stalledAt },
      { status: "needs_description" },
      { status: "paused" },
    ];

    for (const data of others) {
      sentJobs.length = 0;
      await prisma.product.update({ where: { id }, data });
      await expect(deliverJobs([message])).resolves.toEqual(["acknowledged"]);
      expect(sentJobs).toEqual([]);
    }

    expect(planner).toEqual([]);
    await expect(watching()).resolves.toEqual(["old one"]);
  });

  it("applies no plan to a product that is paused while it plans", async () => {
    await addSearch("old one");
    answerModel({}, async () => {
      await prisma.product.update({ where: { id: product.id }, data: { status: "paused" } });
      return planOf({ reddit: ["fresh one"] });
    });

    await deliverJobs([await saveAndTake({ targetTitles: ["Studio owner"] })]);

    await expect(watching()).resolves.toEqual(["old one"]);
  });

  it("plans four times a day at most, and again six hours later for the change after that", async () => {
    const { count } = dailyPlaces;
    let plans = 0;
    const planner = answerModel({}, async () => {
      plans += 1;
      return planOf({ reddit: [`fresh number${String(plans)}`] });
    });
    await addSearch("old one");

    for (let index = 0; index < count; index += 1) {
      await deliverJobs([await saveAndTake({ targetTitles: [`Title ${String(index)}`] })]);
    }

    expect(planner).toHaveLength(count);
    const last = await saveAndTake({ targetTitles: ["Bookkeeper"] });
    await deliverJobs([last]);

    expect(planner).toHaveLength(count);
    await expect(watching()).resolves.toEqual([`fresh number${String(count)}`]);
    expect(sentJobs).toEqual([last]);
    expect(sentJobs.map((job) => jobDelays.get(job))).toEqual([waitForPlaceMs / time.ONE_SECOND]);

    vi.useFakeTimers({ now: Date.now() + dailyPlaces.lifetimeMs, toFake: ["Date"] });
    await deliverJobs([last]);
    expect(planner).toHaveLength(count + 1);
    await expect(watching()).resolves.toEqual([`fresh number${String(count + 1)}`]);
  });
});

describe("a replan that breaks off, on D1 (integration)", () => {
  it("replaces only the rest when the queue repeats it, and writes the offer once", async () => {
    await addSearch("old one", { graded: 9 });
    await addSearch("old two");
    const plans = [
      ["fresh one", "fresh two"],
      ["fresh three", "fresh four"],
    ];
    const requests = answerModel(acmeProfile, async () => planOf({ reddit: plans.shift() }));
    const message = await saveAndTake({ description: "Books meetings" });
    const drop = repositories.productQuery.drop.bind(repositories.productQuery);
    vi.spyOn(repositories.productQuery, "drop")
      .mockImplementationOnce(drop)
      .mockRejectedValueOnce(new Error("D1 lost"));

    await expect(deliverJobs([message])).resolves.toEqual([RETRIED]);
    await expect(watching()).resolves.toEqual(["fresh one", "fresh two", "old two"]);

    await expect(deliverJobs([message])).resolves.toEqual(["acknowledged"]);
    await expect(watching()).resolves.toEqual(["fresh one", "fresh three", "fresh two"]);
    await expect(questionsIn(requests)).resolves.toEqual([
      "product_profile",
      "search_plan",
      "search_plan",
    ]);
  });

  it("never ends with fewer searches on a source, nor without one that had a lead", async () => {
    const perSource = <T>(value: fc.Arbitrary<T>) =>
      fc.record({ reddit: value, x: value, linkedin: value });
    const drop = repositories.productQuery.drop.bind(repositories.productQuery);
    const subscribe = repositories.productQuery.subscribe.bind(repositories.productQuery);

    await fc.assert(
      fc.asyncProperty(
        perSource(fc.array(fc.nat(1), { maxLength: 3 })),
        perSource(fc.nat(4)),
        fc.nat(8),
        async (searches, planned, failingCall) => {
          const { id } = await seedReadySubscriber("replanned");
          product = { ...product, id };
          product = await stored();
          const run = randomUUID().slice(0, 8);
          const withLead: string[] = [];

          for (const source of BUYER_SOURCES) {
            for (const [index, leads] of searches[source].entries()) {
              const phrase = `${run} own ${source} ${String(index)}`;
              await addSearch(phrase, { leads, source });
              withLead.push(...(leads > 0 ? [phrase] : []));
            }
          }

          let attempt = 0;
          answerModel({}, async () => {
            attempt += 1;
            const fresh = (source: keyof typeof planned) =>
              Array.from(
                { length: planned[source] },
                (_, index) => `${run} fresh${String(attempt)} ${String(index)}`,
              );
            return planOf({ reddit: fresh("reddit"), x: fresh("x"), linkedin: fresh("linkedin") });
          });
          const message = await saveAndTake({ targetTitles: [run] });
          let calls = 0;
          const failOnce = () => {
            calls += 1;

            if (calls === failingCall) {
              throw new Error("D1 lost");
            }
          };
          vi.spyOn(repositories.productQuery, "drop").mockImplementation(async (...input) => {
            failOnce();
            return drop(...input);
          });
          vi.spyOn(repositories.productQuery, "subscribe").mockImplementation(async (...input) => {
            failOnce();
            return subscribe(...input);
          });

          const [outcome] = await deliverJobs([message]);

          if (outcome !== "acknowledged") {
            await expect(deliverJobs([message])).resolves.toEqual(["acknowledged"]);
          }

          const counts = await Promise.all(
            BUYER_SOURCES.map(async (source) => ({
              after: (await watching(source)).length,
              before: searches[source].length,
            })),
          );
          expect(counts.every(({ after, before }) => after >= before)).toBe(true);
          const added = counts.reduce((sum, { after, before }) => sum + after - before, 0);
          expect(added).toBeLessThanOrEqual(outcome === "acknowledged" ? 0 : 1);
          await expect(watching()).resolves.toEqual(expect.arrayContaining(withLead));
          vi.restoreAllMocks();
        },
      ),
      { numRuns: 15 },
    );
  }, 60_000);
});

describe("a changed description of a customer, on D1 (integration)", () => {
  it("writes the offer and the ideal customer again before it plans", async () => {
    await addSearch("old one");
    const requests = answerModel(acmeProfile, planOf({ reddit: ["fresh one"] }));

    await deliverJobs([await saveAndTake({ description: "Books meetings" })]);

    await expect(stored()).resolves.toMatchObject({
      ...NEW_CUSTOMER,
      description: "Books meetings",
      name: product.name,
      painPoints: [],
      voice: "",
    });
    await expect(modelInput(requests[0]?.clone())).resolves.toMatchObject({
      description: "Books meetings",
      page_text: null,
    });
    await expect(planInput(requests[1])).resolves.toMatchObject({
      profile: { offer: acmeProfile.offer },
    });
    await expect(watching()).resolves.toEqual(["fresh one"]);
  });

  it("writes them again even when there is no search to replace, and plans nothing", async () => {
    await addSearch("with lead", { leads: 1 });
    const requests = answerModel(acmeProfile, planOf({ reddit: ["fresh one"] }));

    await deliverJobs([await saveAndTake({ description: "Books meetings" })]);

    await expect(questionsIn(requests)).resolves.toEqual(["product_profile"]);
    await expect(stored()).resolves.toMatchObject(NEW_CUSTOMER);
    await expect(watching()).resolves.toEqual(["with lead"]);
  });

  it("keeps the old ones when the model does not understand it, and still plans", async () => {
    await addSearch("old one");
    answerModel({ ...acmeProfile, understood: false }, planOf({ reddit: ["fresh one"] }));

    await deliverJobs([await saveAndTake({ description: "Hello" })]);

    await expect(stored()).resolves.toMatchObject({ offer: "Old offer", icp: "Old customer" });
    await expect(watching()).resolves.toEqual(["fresh one"]);
  });

  it("keeps an offer the founder writes in the meantime", async () => {
    await addSearch("old one");
    const requests = answerModel(acmeProfile, planOf({ reddit: ["fresh one"] }));
    const message = await saveAndTake({ description: "Books meetings" });

    await save({ offer: "Written by hand" });
    await deliverJobs([message]);

    await expect(questionsIn(requests)).resolves.toEqual(["search_plan"]);
    await expect(stored()).resolves.toMatchObject({
      offer: "Written by hand",
      icp: "Old customer",
    });
  });

  it("starts over when the product changes while the offer is written", async () => {
    await addSearch("old one");
    const requests = answerModel(
      async () => {
        if (requests.length === 1) {
          await save({ offer: "Written by hand" });
        }

        return acmeProfile;
      },
      planOf({ reddit: ["fresh one"] }),
    );
    const message = await saveAndTake({ description: "Books meetings" });

    await expect(deliverJobs([message])).resolves.toEqual([RETRIED]);
    await expect(stored()).resolves.toMatchObject({ offer: "Written by hand" });
    await expect(watching()).resolves.toEqual(["old one"]);

    await expect(deliverJobs([message])).resolves.toEqual(["acknowledged"]);
    await expect(stored()).resolves.toMatchObject({ offer: "Written by hand" });
    await expect(watching()).resolves.toEqual(["fresh one"]);
  });

  it.each<[string, Prisma.ProductUncheckedUpdateInput]>([
    ["sets the offer", { description: "Books meetings", offer: "Written by hand" }],
    ["sets the ideal customer", { description: "Books meetings", icp: "Written by hand" }],
    ["clears the description", { description: null }],
    ["changes the pain points", { painPoints: ["clients pay late"] }],
  ])("asks for no new offer in a change that also %s", async (_case, data) => {
    const requests = answerModel(acmeProfile, planOf({}));

    await deliverJobs([await saveAndTake(data)]);

    expect(requests).toEqual([]);
    await expect(stored()).resolves.toMatchObject(data);
  });

  it("forgets the new offer when the description is cleared before it is written", async () => {
    const requests = answerModel(acmeProfile, planOf({}));
    const message = await saveAndTake({ description: "Books meetings" });
    await save({ description: null });

    await expect(deliverJobs([message])).resolves.toEqual(["acknowledged"]);

    expect(requests).toEqual([]);
    await expect(stored()).resolves.toMatchObject({ offer: "Old offer", icp: "Old customer" });
  });
});

describe("a change that cannot be queued, on D1 (integration)", () => {
  it("is taken back as a whole, and starts a session again when it is saved again", async () => {
    await addSearch("old one");
    const failure = new Error("Queue is down");
    const change = { description: "Books meetings", painPoints: ["no show"], voice: "Calm" };
    failNextSend(failure);

    await expect(save(change)).rejects.toThrow(failure);

    expect(sentJobs).toEqual([]);
    await expect(stored()).resolves.toMatchObject({
      description: "Reminds late payers",
      painPoints: [],
      voice: "Calm",
    });
    const requests = answerModel(acmeProfile, planOf({ reddit: ["fresh one"] }));
    await deliverJobs([await saveAndTake(change)]);
    await expect(questionsIn(requests)).resolves.toEqual(["product_profile", "search_plan"]);
  });

  it.each<[string, Prisma.ProductUncheckedUpdateInput]>([
    ["another description", { description: "Pays invoices early" }],
    ["an offer written by hand", { offer: "Written by hand" }],
  ])("still writes the offer for the description before %s", async (_case, data) => {
    const requests = answerModel(acmeProfile, planOf({}));
    const waiting = await saveAndTake({ description: "Books meetings" });
    failNextSend(new Error("Queue is down"));

    await expect(save({ ...data, keywords: ["late invoices"] })).rejects.toThrow("Queue is down");
    await deliverJobs([waiting]);

    await expect(questionsIn(requests)).resolves.toEqual(["product_profile"]);
    await expect(modelInput(requests[0]?.clone())).resolves.toMatchObject({
      description: "Books meetings",
    });
    await expect(stored()).resolves.toMatchObject({
      ...NEW_CUSTOMER,
      description: "Books meetings",
    });
  });

  it("leaves the replan that already waits in place when only the keywords are taken back", async () => {
    await addSearch("old one");
    answerModel({}, planOf({ reddit: ["fresh one"] }));
    const waiting = await saveAndTake({ targetTitles: ["Studio owner"] });
    failNextSend(new Error("Queue is down"));

    await expect(save({ keywords: ["late invoices"] })).rejects.toThrow("Queue is down");

    await expect(stored()).resolves.toMatchObject({
      keywords: [],
      targetTitles: ["Studio owner"],
    });
    await save({ targetTitles: ["Bookkeeper"] });
    expect(takeReplans()).toEqual([]);
    await deliverJobs([waiting]);
    await expect(watching()).resolves.toEqual(["fresh one"]);
  });
});

describe("a change while the plan has lapsed, on D1 (integration)", () => {
  const rival = {
    name: "Rival",
    domain: "rival.example",
    linkedinUrl: "https://linkedin.com/company/rival",
    xHandle: null,
  };
  const twin = {
    name: "Twin",
    domain: "twin.example",
    linkedinUrl: "https://linkedin.com/company/twin",
    xHandle: null,
  };

  async function watch(competitor: typeof rival): Promise<void> {
    for (const search of competitorSearches(competitor)) {
      await subscribeProduct({ ...search, product }, new Date(Date.now() - time.ONE_HOUR));
    }
  }

  function sentToEngine(): EngineMessage[] {
    return sentJobs.splice(0).filter(({ type }) => type !== "query.poll");
  }

  it("stops at once what costs nothing to stop, and does the rest when the organization pays again", async () => {
    await prisma.product.update({
      where: { id: product.id },
      data: { competitors: [rival], keywords: ["removed keyword"] },
    });
    await addSearch("old one");
    await addSearch("removed keyword", { origin: "keyword" });
    await watch(rival);
    await seedLeads(product, 2, "ready");
    await seedLeads(product, 1, "hidden");
    const requests = answerModel(acmeProfile, planOf({ reddit: ["fresh one"] }));
    await pay("canceled");
    sentJobs.length = 0;

    await save({ competitors: [twin], keywords: ["added keyword"] });
    await save({ description: "Books meetings" });
    await expect(deliverJobs(sentToEngine())).resolves.toEqual(["acknowledged", "acknowledged"]);

    await expect(watching()).resolves.toEqual(["old one"]);
    expect(requests).toEqual([]);
    expect(sentJobs).toEqual([]);

    await pay("active");
    await resumePaidWork(product.organizationId);
    const missed = sentToEngine();
    expect(missed).toEqual([
      {
        type: "targeting.apply",
        productId: product.id,
        changedAt: expect.any(String),
        addedCompetitors: ["twin.example"],
        addedKeywords: ["added keyword"],
        haveTargetsChanged: false,
        removedCompetitors: [],
        removedKeywords: [],
      },
      {
        type: "searches.replan",
        productId: product.id,
        changedAt: expect.any(String),
      },
    ]);
    await expect(deliverJobs(missed)).resolves.toEqual(["acknowledged", "acknowledged"]);

    const added = ["added keyword", "added keyword", "added keyword", "twin.example"];
    await expect(watching()).resolves.toEqual([...added, "fresh one"].toSorted());
    await expect(stored()).resolves.toMatchObject(NEW_CUSTOMER);
    await expect(leadsByStatus()).resolves.toEqual({ ready: 2, new: 1 });

    sentJobs.length = 0;
    await resumePaidWork(product.organizationId);
    expect(sentToEngine()).toEqual([expect.objectContaining({ type: "lead.enrich" })]);
  });

  it("stops the searches for people when the targets change, and plans them when it pays again", async () => {
    const { id: productId } = product;
    await prisma.product.update({
      where: { id: productId },
      data: { trackedEvents: ["job_change"] },
    });
    await subscribeProduct(
      {
        product,
        source: "linkedin",
        kind: "job_change",
        spec: {
          type: "people",
          productId,
          event: "job_change",
          titles: ["head of sales"],
          industries: [],
          companySizes: [],
          locations: [],
        },
      },
      new Date(Date.now() - time.ONE_HOUR),
    );
    await pay("canceled");
    sentJobs.length = 0;

    await save({ targetTitles: ["Studio owner"] });
    await deliverJobs(sentToEngine());
    await expect(prisma.productQuery.count({ where: { droppedAt: null } })).resolves.toBe(0);

    await pay("active");
    await resumePaidWork(product.organizationId);
    expect(sentToEngine()).toMatchObject([
      { type: "events.plan" },
      { type: "targeting.apply", haveTargetsChanged: false },
      { type: "searches.replan" },
    ]);
  });

  it("is still applied when the queue is down as the organization pays again", async () => {
    await addSearch("old one");
    await pay("canceled");
    await deliverJobs([await saveAndTake({ targetTitles: ["Studio owner"] })]);
    await pay("active");
    failNextSend(new Error("Queue is down"));

    await expect(resumePaidWork(product.organizationId)).rejects.toThrow("Queue is down");
    expect(sentJobs).toEqual([]);

    answerModel(acmeProfile, planOf({ reddit: ["fresh one"], x: ["fresh post"] }));
    await resumePaidWork(product.organizationId);
    await expect(deliverBuildJobs()).resolves.toEqual(["acknowledged"]);
    await expect(watching("reddit")).resolves.toEqual(["fresh one", "old one"]);

    answerModel(acmeProfile, planOf({ reddit: ["fresh two"], x: ["fresh other"] }));
    await expect(deliverJobs(takeJobs("searches.replan"))).resolves.toEqual(["acknowledged"]);
    await expect(watching("reddit")).resolves.toEqual(["fresh one", "fresh two"]);
    await expect(watching("x")).resolves.toEqual(["fresh post"]);
  });

  it("remembers nothing for a deleted organization", async () => {
    await addSearch("old one");
    const message = await saveAndTake({ targetTitles: ["Studio owner"] });
    const { organizationId } = product;
    await prisma.organization.update({
      where: { id: organizationId },
      data: { deletedAt: new Date() },
    });

    await expect(deliverJobs([message])).resolves.toEqual(["acknowledged"]);

    sentJobs.length = 0;
    await prisma.organization.update({ where: { id: organizationId }, data: { deletedAt: null } });
    await resumePaidWork(organizationId);
    expect(sentJobs).toEqual([]);
  });
});
