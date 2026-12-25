import { BuyingEvent, prisma, repositories, type Product, type SignalQuery } from "@huglead/db";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { consumeEngineBatch } from "../../src/engine/consumer.js";
import { dispatchDueQueries } from "../../src/engine/dispatcher.js";
import type { EngineMessage, EngineMessageType } from "../../src/engine/messages.js";
import { previewConstants } from "../../src/engine/preview/constants.js";
import {
  currentUnpaidRun,
  reserveCost,
  type UnpaidRun,
} from "../../src/engine/preview/unpaid-run.js";
import { subscribeProduct, type SubscribeInput } from "../../src/engine/subscriptions.js";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import { batchOf, delivery, outcomes } from "../helpers/engine-batch.js";
import { seedLead } from "../helpers/engine-leads.js";
import {
  memorySource,
  newSignal,
  phraseQuery,
  resetEngine,
  storedQuery,
} from "../helpers/engine-source.js";
import { previewTimes, seedUnpaid, subscribePaying } from "../helpers/preview.js";

type Ran = Partial<Record<EngineMessageType, UnpaidRun["kind"] | "paid">>;

const { sources } = memorySource();
const PAID: Ran = {
  "accounts.sync": "paid",
  "customer.write": "paid",
  "digest.send": "paid",
  "events.plan": "paid",
  "lead.draft": "paid",
  "lead.enrich": "paid",
  "profile.build": "paid",
  "query.collect": "paid",
  "query.poll": "paid",
  "rejection.changed": "paid",
  "searches.extend": "paid",
  "searches.replan": "paid",
  "signals.grade": "paid",
  "targeting.apply": "paid",
};
const NOTHING: Ran = { "digest.send": "paid" };

function paidSearch(product: Product, type: SignalQuery["spec"]["type"]): SubscribeInput {
  const { id: productId } = product;

  if (type === "own_mentions") {
    const spec = { type, productId, xHandle: "orbit" } as const;
    return { product, source: "x", kind: "engaging_own", spec };
  }

  return type === "jobs"
    ? {
        product,
        source: "linkedin",
        kind: "hiring",
        spec: { type: "jobs", productId, search: "sales manager", location: null },
      }
    : {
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
      };
}

async function deliverEach(messages: readonly EngineMessage[]): Promise<Ran> {
  const ran: Ran = {};
  const load = async () => async (message: EngineMessage) => {
    ran[message.type] = currentUnpaidRun()?.kind ?? "paid";
  };

  await consumeEngineBatch(batchOf(...messages.map((job) => delivery(job.type, job))), {
    "accounts.sync": load,
    "customer.write": load,
    "digest.send": load,
    "events.plan": load,
    "lead.draft": load,
    "lead.enrich": load,
    "profile.build": load,
    "query.collect": load,
    "query.poll": load,
    "rejection.changed": load,
    "searches.extend": load,
    "searches.replan": load,
    "signals.grade": load,
    "targeting.apply": load,
  });

  return ran;
}

async function jobsOf(product: Product): Promise<EngineMessage[]> {
  const { id: productId, organizationId } = product;
  const { query } = await subscribeProduct(phraseQuery(product, `rival ${productId}`), new Date());
  const { id: leadId } = await seedLead(product, { grade: { queryId: query.id } });
  const changedAt = product.updatedAt.toISOString();
  sentJobs.length = 0;

  return [
    { type: "profile.build", productId },
    { type: "customer.write", productId, startedAt: changedAt },
    { type: "searches.extend", productId, round: 2, queryIds: [query.id] },
    { type: "searches.replan", productId, changedAt },
    { type: "events.plan", productId },
    { type: "accounts.sync", productId },
    {
      type: "targeting.apply",
      productId,
      changedAt,
      haveTargetsChanged: true,
      addedCompetitors: [],
      addedKeywords: [],
      removedCompetitors: [],
      removedKeywords: [],
    },
    { type: "query.poll", queryId: query.id },
    { type: "query.collect", queryId: query.id, externalRunId: "run-1" },
    { type: "signals.grade", productId, signalIds: ["signal-1"] },
    { type: "lead.enrich", leadId },
    { type: "lead.draft", leadId },
    { type: "rejection.changed", leadId },
    { type: "digest.send", organizationId },
  ];
}

beforeEach(async () => {
  await resetEngine();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("the gate in front of every engine job, on D1 (integration)", () => {
  it.each<[string, () => Promise<Product>, Ran]>([
    [
      "everything for an organization that pays",
      async () => {
        const product = await seedUnpaid();
        await subscribePaying(product.organizationId, "past_due");
        return product;
      },
      PAID,
    ],
    ["nothing for one that never paid", async () => seedUnpaid(), NOTHING],
    [
      "nothing for one that stopped paying, not even in an open preview",
      async () => {
        const product = await seedUnpaid({
          onboardingStep: "address",
          previewEndsAt: previewTimes.searching(),
        });
        await subscribePaying(product.organizationId, "canceled");
        return product;
      },
      NOTHING,
    ],
    [
      "nothing for a deleted one that still has a subscription",
      async () => {
        const product = await seedUnpaid();
        await subscribePaying(product.organizationId);
        await prisma.organization.update({
          where: { id: product.organizationId },
          data: { deletedAt: new Date() },
        });
        return product;
      },
      NOTHING,
    ],
    [
      "the search for leads and what rejections teach while a preview searches, but no message or second round",
      async () => seedUnpaid({ previewEndsAt: previewTimes.searching() }),
      {
        ...NOTHING,
        "lead.enrich": "preview",
        "profile.build": "preview",
        "query.collect": "preview",
        "query.poll": "preview",
        "rejection.changed": "preview",
        "signals.grade": "preview",
      },
    ],
    [
      "no new search or grade three minutes later",
      async () => seedUnpaid({ previewEndsAt: previewTimes.searched() }),
      {
        ...NOTHING,
        "lead.enrich": "preview",
        "profile.build": "preview",
        "rejection.changed": "preview",
      },
    ],
    [
      "only what rejections teach once the window has closed",
      async () => seedUnpaid({ previewEndsAt: previewTimes.ended() }),
      { ...NOTHING, "rejection.changed": "preview" },
    ],
    [
      "only the analysis and the ideal customer while onboarding has not opened a preview",
      async () => seedUnpaid({ onboardingStep: "address" }),
      { ...NOTHING, "customer.write": "analysis", "profile.build": "analysis" },
    ],
  ])("runs %s", async (_case, seed, expected) => {
    const jobs = await jobsOf(await seed());

    await expect(deliverEach(jobs)).resolves.toEqual(expected);
    expect([...outcomes.values()]).toEqual(jobs.map(() => "acknowledged"));
  });

  it("searches no more after five leads and enriches only the first five", async () => {
    const product = await seedUnpaid({ previewEndsAt: previewTimes.searching() });
    const jobs = await jobsOf(product);
    const leads = [];

    for (let count = 0; count < previewConstants.leadGoal; count += 1) {
      leads.push(await seedLead(product));
    }

    await expect(deliverEach(jobs)).resolves.toEqual({
      ...NOTHING,
      "lead.enrich": "preview",
      "profile.build": "preview",
      "rejection.changed": "preview",
    });

    const sixth: EngineMessage = { type: "lead.enrich", leadId: leads.at(-1)?.id ?? "" };
    const fifth: EngineMessage = { type: "lead.enrich", leadId: leads.at(-2)?.id ?? "" };
    await expect(deliverEach([sixth])).resolves.toEqual({});
    await expect(deliverEach([fifth])).resolves.toEqual({ "lead.enrich": "preview" });
  });

  it("runs a search shared with a paying organization as paid, and else for the first open preview", async () => {
    const full = await seedUnpaid({ previewEndsAt: previewTimes.searching() });
    const open = await seedUnpaid({ previewEndsAt: previewTimes.searching() });
    const paying = await seedUnpaid();
    const { query } = await subscribeProduct(phraseQuery(full, "rival login"), new Date());
    await subscribeProduct(phraseQuery(open, "rival login"), new Date());
    const runs: Array<UnpaidRun | undefined> = [];
    const deliverPoll = async () =>
      consumeEngineBatch(batchOf(delivery("poll", { type: "query.poll", queryId: query.id })), {
        "query.poll": async () => async () => {
          runs.push(currentUnpaidRun());
        },
      });

    for (let count = 0; count < previewConstants.leadGoal; count += 1) {
      await seedLead(full);
    }

    await deliverPoll();
    await subscribeProduct(phraseQuery(paying, "rival login"), new Date());
    await subscribePaying(paying.organizationId);
    await deliverPoll();

    expect(runs).toEqual([
      expect.objectContaining({ kind: "preview", productId: open.id, queryId: query.id }),
      undefined,
    ]);
  });

  it.each<SignalQuery["spec"]["type"]>(["people", "jobs", "own_mentions"])(
    "runs no search for %s in a preview, even one that is already there",
    async (type) => {
      const product = await seedUnpaid({
        previewEndsAt: previewTimes.searching(),
        trackedEvents: Object.values(BuyingEvent),
      });
      const { query } = await subscribeProduct(paidSearch(product, type), new Date());
      const poll: EngineMessage = { type: "query.poll", queryId: query.id };
      const collect: EngineMessage = { ...poll, type: "query.collect", externalRunId: "run-1" };

      await expect(deliverEach([poll, collect])).resolves.toEqual({});

      await subscribePaying(product.organizationId);
      await expect(deliverEach([poll])).resolves.toEqual({ "query.poll": "paid" });
    },
  );

  it("makes a first run due again when the budget refuses it", async () => {
    const product = await seedUnpaid({ previewEndsAt: previewTimes.searching() });
    const { query } = await subscribeProduct(
      phraseQuery(product, "rival price"),
      new Date(),
      sources,
    );
    await repositories.providerUsage.create({
      provider: "treg",
      operation: "preview:posts",
      units: 1,
      costMicros: previewConstants.runCapMicros,
      productId: product.id,
    });

    await consumeEngineBatch(batchOf(delivery("poll", { type: "query.poll", queryId: query.id })), {
      "query.poll": async () => async () => {
        await reserveCost({ maxCostMicros: 1, operation: "posts", provider: "treg" });
      },
    });

    expect((await storedQuery(query)).nextRunAt.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("gives dropped work back, so that it is done once the organization pays", async () => {
    const product = await seedUnpaid({ previewEndsAt: previewTimes.searching() });
    const { query } = await subscribeProduct(
      phraseQuery(product, "rival sync"),
      new Date(),
      sources,
    );
    const { ids } = await repositories.signal.insertMissing("reddit", [newSignal("a")]);
    await prisma.signalGrade.create({
      data: {
        organizationId: product.organizationId,
        productId: product.id,
        queryId: query.id,
        queuedAt: new Date(),
        signalId: ids[0] ?? "",
      },
    });
    await prisma.product.update({
      where: { id: product.id },
      data: { previewEndsAt: previewTimes.searched() },
    });
    sentJobs.length = 0;

    await deliverEach([
      { type: "signals.grade", productId: product.id, signalIds: ids },
      { type: "query.poll", queryId: query.id },
    ]);

    await expect(prisma.signalGrade.findFirstOrThrow()).resolves.toMatchObject({ queuedAt: null });
    expect((await storedQuery(query)).nextRunAt.getTime()).toBeLessThanOrEqual(Date.now());

    await dispatchDueQueries(new Date(), sources);
    await expect(storedQuery(query)).resolves.toMatchObject({ status: "stopped" });
    expect(sentJobs).toEqual([]);

    await subscribePaying(product.organizationId);
    await dispatchDueQueries(new Date(), sources);
    expect(sentJobs).toEqual([{ type: "query.poll", queryId: query.id }]);
  });
});
