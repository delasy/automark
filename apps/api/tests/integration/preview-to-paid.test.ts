import { BuyingEvent, prisma, type Product, repositories, type SignalSource } from "@huglead/db";
import { httpStatus } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consumeEngineBatch } from "../../src/engine/consumer.js";
import { dispatchDueQueries } from "../../src/engine/dispatcher.js";
import { buildProfileJob } from "../../src/engine/jobs/build-profile.job.js";
import type { EngineMessageType } from "../../src/engine/messages.js";
import { previewConstants } from "../../src/engine/preview/constants.js";
import {
  finishPaidOnboardings,
  resumePaidWork,
} from "../../src/engine/preview/resume-paid-work.js";
import { profileConstants } from "../../src/engine/profile/constants.js";
import type { SignalSources } from "../../src/engine/sources/registry.js";
import { failNextSend, sentJobs } from "../helpers/cloudflare-workers.js";
import { batchOf, delivery } from "../helpers/engine-batch.js";
import { seedLead } from "../helpers/engine-leads.js";
import {
  acmePage,
  acmeProfile,
  answerBrands,
  answerModel,
  answerScrape,
  deliverBuildJobs,
} from "../helpers/engine-profile.js";
import {
  deliverGradeJobs,
  deliverQueryJobs,
  memorySource,
  newSignal,
  pollResult,
  resetEngine,
} from "../helpers/engine-source.js";
import { installFetchRoutes } from "../helpers/fetch-routes.js";
import { answerGrades } from "../helpers/grader.js";
import {
  costRows,
  endWhenStartedAgo,
  previewTimes,
  seedUnpaid,
  subscribePaying,
} from "../helpers/preview.js";

const { mockReportError } = vi.hoisted(() => {
  process.env.CONTEXT_DEV_API_KEY = "context-test-key";
  process.env.OPENROUTER_API_KEY = "openrouter-test-key";

  return { mockReportError: vi.fn() };
});

vi.mock("node:dns/promises", () => ({
  lookup: async () => [{ address: "203.0.113.10", family: 4 }],
}));
vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
  reportMessage: vi.fn(),
}));

function phrases(source: string, count: number, kind = "asking") {
  return Array.from({ length: count }, (_, index) => ({
    phrase: `${source} phrase ${String(index)}`,
    kind,
  }));
}

const widePlan = {
  reddit: phrases("reddit", 12),
  x: phrases("x", 12),
  linkedin: phrases("linkedin", 8),
  web: phrases("web", 8, "funding"),
};
const ANALYSED = {
  description: null,
  icp: "",
  name: "acme.example",
  offer: "",
  onboardingStep: "address",
  status: "building",
  url: "https://acme.example",
} as const;
const LONG_AGO = new Date(Date.now() - 2 * profileConstants.buildStalledAfterMs);

async function deliverBuild(
  { id: productId }: Product,
  sources: SignalSources = memorySource().sources,
): Promise<unknown[]> {
  sentJobs.push({ type: "profile.build", productId });
  return deliverBuildJobs({
    "profile.build": async () => (message) => buildProfileJob(message, sources),
  });
}

async function searchCounts({ id }: Product): Promise<Partial<Record<SignalSource, number>>> {
  const searches = await repositories.productQuery.listByProductId(id);
  const bySource = Map.groupBy(
    searches.filter(({ droppedAt }) => droppedAt === null),
    ({ query }) => (query.spec.type === "phrase" ? query.source : query.spec.type),
  );

  return Object.fromEntries([...bySource].map(([source, { length }]) => [source, length]));
}

async function openPreview({ id }: Product): Promise<void> {
  await prisma.product.update({
    where: { id },
    data: { previewEndsAt: previewTimes.searching(), status: "building" },
  });
}

async function stored({ id }: Product) {
  return repositories.product.findById(id);
}

function sentTypes(): EngineMessageType[] {
  return [...new Set(sentJobs.map(({ type }) => type))].toSorted();
}

function answerProfile(): Request[] {
  answerScrape(acmePage);
  answerBrands({ "rival.example": { linkedin: "https://linkedin.com/company/rival" } });
  return answerModel(acmeProfile, widePlan);
}

beforeEach(async () => {
  sentJobs.length = 0;
  mockReportError.mockReset();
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

describe("from the analysis to the first payment, on D1 (integration)", () => {
  it("analyses the website without starting a search", async () => {
    const product = await seedUnpaid(ANALYSED);
    answerProfile();

    await expect(deliverBuild(product)).resolves.toEqual(["acknowledged"]);

    await expect(stored(product)).resolves.toMatchObject({
      name: "Acme",
      offer: acmeProfile.offer,
      onboardingStep: "address",
      status: "ready",
    });
    await expect(searchCounts(product)).resolves.toEqual({});
    expect(sentJobs).toEqual([]);
    const operations = (await costRows(product.id)).map(({ operation }) => operation);
    expect(operations.length).toBeGreaterThan(0);
    expect(operations.every((operation) => operation.startsWith("analysis:"))).toBe(true);
  });

  it("searches once within the small plan, then finds and grades leads without a message", async () => {
    const product = await seedUnpaid({ onboardingStep: "address" });
    const { poll, sources } = memorySource();
    poll.mockResolvedValue(pollResult([newSignal("a"), newSignal("b")]));
    answerProfile();
    await openPreview(product);

    await deliverBuild(product, sources);

    const { linkedin, reddit, x } = previewConstants.searchMix;
    await expect(searchCounts(product)).resolves.toEqual({ linkedin, reddit, x });
    await expect(stored(product)).resolves.toMatchObject({
      onboardingStep: "address",
      status: "ready",
    });
    expect(sentTypes()).toEqual(["query.poll"]);

    await deliverQueryJobs(sources);
    expect(poll).toHaveBeenCalledTimes(reddit);
    answerGrades();
    await deliverGradeJobs();

    await expect(prisma.lead.count({ where: { productId: product.id } })).resolves.toBe(2);
    expect(sentTypes()).toEqual(["lead.enrich"]);
    await expect(
      prisma.providerUsage.count({ where: { operation: { startsWith: "preview:" } } }),
    ).resolves.toBeGreaterThan(0);

    sentJobs.length = 0;
    await dispatchDueQueries(new Date(), sources);
    expect(sentJobs).toEqual([]);
  });

  it.each([
    { chosen: undefined, jobs: 0 },
    { chosen: Object.values(BuyingEvent), jobs: 1 },
  ])(
    "looks for no people or jobs before payment, and after it only for the events in $chosen",
    async ({ chosen, jobs }) => {
      const product = await seedUnpaid({ onboardingStep: "address", trackedEvents: chosen });
      const { linkedin, reddit, x } = previewConstants.searchMix;
      const requests = answerProfile();
      await openPreview(product);
      await deliverBuild(product);
      const asked = requests.length;

      await consumeEngineBatch(
        batchOf(delivery("events", { type: "events.plan", productId: product.id })),
      );

      expect(sentTypes()).toEqual(["query.poll"]);
      expect(requests).toHaveLength(asked);
      await expect(searchCounts(product)).resolves.toEqual({ linkedin, reddit, x });

      await subscribePaying(product.organizationId);
      await resumePaidWork(product.organizationId);
      await deliverBuildJobs({
        "profile.build": async () => (message) => buildProfileJob(message, memorySource().sources),
      });

      expect(sentJobs.filter(({ type }) => type === "events.plan")).toEqual(
        Array.from({ length: jobs }, () => ({ type: "events.plan", productId: product.id })),
      );
    },
  );

  it.each(["before", "while"])(
    "starts no search when its time runs out %s it plans, so that it can start over",
    async (when) => {
      const product = await seedUnpaid({ onboardingStep: "address" });
      const requests = answerModel(acmeProfile, async () => {
        vi.setSystemTime(Date.now() + previewConstants.searchMs);
        return widePlan;
      });
      await openPreview(product);

      if (when === "before") {
        const { leastSearchMs, searchMs } = previewConstants;
        await prisma.product.update({
          where: { id: product.id },
          data: { previewEndsAt: endWhenStartedAgo(searchMs - leastSearchMs) },
        });
      }

      vi.useFakeTimers({ toFake: ["Date"] });

      try {
        await expect(deliverBuild(product)).resolves.toEqual(["acknowledged"]);
      } finally {
        vi.useRealTimers();
      }

      expect(requests).toHaveLength(when === "before" ? 0 : 1);
      await expect(prisma.productQuery.count({ where: { productId: product.id } })).resolves.toBe(
        0,
      );
      await expect(stored(product)).resolves.toMatchObject({ status: "ready" });
    },
  );

  it("runs the full plan once the organization pays, and continues with the leads it had", async () => {
    const product = await seedUnpaid({ onboardingStep: "payment" });
    const { sources } = memorySource();
    answerProfile();
    await openPreview(product);
    await deliverBuild(product, sources);
    const { id: leadId } = await seedLead(product, { lead: { status: "new" } });
    sentJobs.length = 0;

    await subscribePaying(product.organizationId);
    await resumePaidWork(product.organizationId);

    expect(sentJobs).toEqual([{ type: "profile.build", productId: product.id }]);
    await expect(stored(product)).resolves.toMatchObject({ status: "building" });

    await deliverBuildJobs({
      "profile.build": async () => (message) => buildProfileJob(message, sources),
    });

    const { linkedin, reddit, web, x } = profileConstants.searchMix;
    await expect(searchCounts(product)).resolves.toEqual({ linkedin, reddit, web, x });
    await expect(stored(product)).resolves.toMatchObject({
      onboardingStep: null,
      previewEndsAt: null,
      status: "ready",
    });
    expect(sentJobs).toContainEqual({ type: "lead.enrich", leadId });
    expect(sentTypes()).toEqual(["lead.enrich", "query.poll", "searches.extend"]);
  });

  it("stops the build when the money is spent, and keeps what the analysis wrote", async () => {
    const product = await seedUnpaid(ANALYSED);
    await repositories.providerUsage.create({
      provider: "treg",
      operation: "analysis:posts",
      units: 1,
      costMicros: previewConstants.runCapMicros,
      productId: product.id,
    });
    const requests = answerProfile();

    await expect(deliverBuild(product)).resolves.toEqual(["acknowledged"]);

    await expect(stored(product)).resolves.toMatchObject({ status: "needs_description" });
    expect(requests).toEqual([]);

    await prisma.product.update({ where: { id: product.id }, data: { offer: "Chases invoices" } });
    await openPreview(product);
    await repositories.providerUsage.create({
      provider: "treg",
      operation: "preview:posts",
      units: 1,
      costMicros: previewConstants.runCapMicros,
      productId: product.id,
    });

    await expect(deliverBuild(product)).resolves.toEqual(["acknowledged"]);
    await expect(stored(product)).resolves.toMatchObject({ status: "ready" });
  });

  it.each([
    ["ends", async () => widePlan],
    ["fails", async () => new Response("no credits", { status: httpStatus.PAYMENT_REQUIRED })],
  ])(
    "runs the full plan of a founder who paid while the plan was made, when it %s",
    async (_case, plan) => {
      const product = await seedUnpaid({ onboardingStep: "payment" });
      const { sources } = memorySource();
      answerModel(acmeProfile, async () => {
        await subscribePaying(product.organizationId);
        return plan();
      });
      await openPreview(product);

      await expect(deliverBuild(product, sources)).resolves.toEqual(["acknowledged"]);

      expect(sentJobs).toContainEqual({ type: "profile.build", productId: product.id });
      await expect(stored(product)).resolves.toMatchObject({ status: "building" });

      answerModel(acmeProfile, widePlan);
      await deliverBuildJobs({
        "profile.build": async () => (message) => buildProfileJob(message, sources),
      });

      const { linkedin, reddit, web, x } = profileConstants.searchMix;
      await expect(searchCounts(product)).resolves.toEqual({ linkedin, reddit, web, x });
      await expect(stored(product)).resolves.toMatchObject({
        onboardingStep: null,
        status: "ready",
      });
    },
  );

  it("gives the profile back at once when the vendor refuses for good", async () => {
    const product = await seedUnpaid({ onboardingStep: "leads" });
    answerModel(acmeProfile, new Response("no credits", { status: httpStatus.PAYMENT_REQUIRED }));
    await openPreview(product);

    await expect(deliverBuild(product)).resolves.toEqual(["acknowledged"]);

    await expect(stored(product)).resolves.toMatchObject({ status: "ready" });
    await expect(searchCounts(product)).resolves.toEqual({});
  });

  it("runs the full plan once when the founder paid while a call waited for the budget", async () => {
    const product = await seedUnpaid({ onboardingStep: "payment" });
    await openPreview(product);
    vi.spyOn(repositories.providerUsage, "reserveCost").mockImplementationOnce(async () => {
      await subscribePaying(product.organizationId);
      return null;
    });
    vi.spyOn(repositories.providerUsage, "costOfUnpaidRun").mockResolvedValue({
      reservedMicros: 1,
      settledMicros: 0,
    });

    await expect(deliverBuild(product)).resolves.toEqual(["acknowledged"]);

    expect(sentJobs).toEqual([{ type: "profile.build", productId: product.id }]);
  });

  it("starts the full plan of a typed description whose preview got no answer", async () => {
    const product = await seedUnpaid({
      description: "Reminds late payers",
      offer: "",
      onboardingStep: "leads",
      url: null,
    });
    answerModel(new Response("no credits", { status: httpStatus.PAYMENT_REQUIRED }));
    await openPreview(product);
    await deliverBuild(product);
    await expect(stored(product)).resolves.toMatchObject({ status: "ready" });
    sentJobs.length = 0;

    await subscribePaying(product.organizationId);
    await resumePaidWork(product.organizationId);

    expect(sentJobs).toEqual([{ type: "profile.build", productId: product.id }]);
  });

  it("leaves a product alone that finished while the build was refused", async () => {
    const product = await seedUnpaid(ANALYSED);
    vi.spyOn(repositories.providerUsage, "reserveCost").mockImplementationOnce(async () => {
      await prisma.product.update({ where: { id: product.id }, data: { status: "ready" } });
      return null;
    });

    await deliverBuild(product);

    await expect(stored(product)).resolves.toMatchObject({ status: "ready" });
  });
});

describe("resumePaidWork and finishPaidOnboardings, on D1 (integration)", () => {
  async function seedPaid(data: Parameters<typeof seedUnpaid>[0] = {}): Promise<Product> {
    const product = await seedUnpaid(data);
    await subscribePaying(product.organizationId);
    return product;
  }

  it("only continues with waiting leads when there was no onboarding", async () => {
    const product = await seedPaid();
    const { id: leadId } = await seedLead(product, { lead: { status: "new" } });
    await seedLead(product, { lead: { status: "ready" } });

    await resumePaidWork(product.organizationId);

    expect(sentJobs).toEqual([{ type: "lead.enrich", leadId }]);
    await expect(stored(product)).resolves.toMatchObject({ status: "ready" });
  });

  it.each([
    ["a finished analysis", { status: "ready" }, true],
    ["a build that stopped after the profile", { status: "needs_description" }, true],
    ["a build that never ended", { status: "building", updatedAt: LONG_AGO }, true],
    ["a build that still runs", { status: "building", updatedAt: new Date() }, false],
    ["no description yet", { offer: "", status: "needs_description" }, false],
    ["a pause", { status: "paused" }, false],
  ] as const)("starts the full plan after %s: %s", async (_case, data, isStarted) => {
    const product = await seedPaid({ onboardingStep: "payment", ...data });

    await resumePaidWork(product.organizationId);

    expect(sentJobs).toEqual(isStarted ? [{ type: "profile.build", productId: product.id }] : []);
  });

  it("catches up on the events chosen while the organization did not pay", async () => {
    const product = await seedUnpaid({ trackedEvents: [BuyingEvent.job_opening] });
    await subscribePaying(product.organizationId);

    await resumePaidWork(product.organizationId);

    expect(sentJobs).toEqual([{ type: "events.plan", productId: product.id }]);
  });

  it.each([
    ["at once for a finished product", null],
    ["after the full plan", "payment"],
  ])("starts reading the accounts saved before payment, %s", async (_case, onboardingStep) => {
    const product = await seedPaid({
      onboardingStep,
      ownAccounts: { companyXHandle: "acme", confirmed: ["companyXHandle"] },
    });
    const { id: productId } = product;
    answerProfile();

    await resumePaidWork(product.organizationId);
    await deliverBuildJobs({
      "profile.build": async () => (message) => buildProfileJob(message, memorySource().sources),
    });

    expect(sentJobs).toContainEqual({ type: "accounts.sync", productId });
  });

  it("puts the product back when the queue is down, and the five-minute job repairs it", async () => {
    const product = await seedPaid({ onboardingStep: "payment" });
    failNextSend(new Error("queue unavailable"));

    await expect(resumePaidWork(product.organizationId)).rejects.toThrow("queue unavailable");
    await expect(stored(product)).resolves.toMatchObject({ status: "ready" });

    failNextSend(new Error("queue still unavailable"));
    await finishPaidOnboardings();
    expect(mockReportError).toHaveBeenCalledTimes(1);
    expect(sentJobs).toEqual([]);

    await finishPaidOnboardings();
    await finishPaidOnboardings();
    expect(sentJobs).toEqual([{ type: "profile.build", productId: product.id }]);
  });

  it("repairs waiting leads the queue did not take, with the five-minute job", async () => {
    const product = await seedPaid();
    const { id: leadId } = await seedLead(product, { lead: { status: "new" } });
    failNextSend(new Error("queue unavailable"));
    await expect(resumePaidWork(product.organizationId)).rejects.toThrow("queue unavailable");

    await finishPaidOnboardings();
    expect(sentJobs).toEqual([{ type: "profile.build", productId: product.id }]);

    answerProfile();
    await deliverBuildJobs({
      "profile.build": async () => (message) => buildProfileJob(message, memorySource().sources),
    });
    expect(sentJobs).toContainEqual({ type: "lead.enrich", leadId });
    await expect(stored(product)).resolves.toMatchObject({ onboardingStep: null, status: "ready" });
  });

  it("starts a build over that was dropped while the organization did not pay", async () => {
    const product = await seedPaid({ status: "building", updatedAt: new Date() });

    await resumePaidWork(product.organizationId);

    expect(sentJobs).toEqual([{ type: "profile.build", productId: product.id }]);
    await expect(stored(product)).resolves.toMatchObject({
      onboardingStep: "payment",
      status: "building",
    });
  });

  it("restarts a paid build that keeps failing three times a day, and no more", async () => {
    const product = await seedPaid({ onboardingStep: "payment" });

    for (let tick = 0; tick < previewConstants.paidBuildRestarts.count + 2; tick += 1) {
      await prisma.product.update({ where: { id: product.id }, data: { status: "ready" } });
      await finishPaidOnboardings();
    }

    expect(sentJobs).toHaveLength(previewConstants.paidBuildRestarts.count);
  });

  it("starts one build when payment is reported twice at once", async () => {
    const product = await seedPaid({ onboardingStep: "payment" });

    await Promise.all([
      resumePaidWork(product.organizationId),
      resumePaidWork(product.organizationId),
    ]);

    expect(sentJobs).toEqual([{ type: "profile.build", productId: product.id }]);
  });

  it("does nothing for an organization that has not paid", async () => {
    await seedUnpaid({ onboardingStep: "payment", updatedAt: LONG_AGO });

    await finishPaidOnboardings();

    expect(sentJobs).toEqual([]);
  });

  it("drops the build of an organization that stopped paying before it ran", async () => {
    const product = await seedPaid({ onboardingStep: "payment", status: "building" });
    await prisma.organizationSubscription.updateMany({ data: { status: "canceled" } });
    const build = vi.fn();

    await consumeEngineBatch(
      batchOf(delivery(randomUUID(), { type: "profile.build", productId: product.id })),
      { "profile.build": async () => build },
    );

    expect(build).not.toHaveBeenCalled();
  });
});
