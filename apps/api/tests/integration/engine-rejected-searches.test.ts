import { type Lead, prisma, RejectionCode, repositories } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consumeEngineBatch } from "../../src/engine/consumer.js";
import { rejectionChangedJob } from "../../src/engine/jobs/rejection-changed.job.js";
import { recordOutcome, rejectLead, undoOutcome } from "../../src/engine/outcomes.js";
import type { planSearches } from "../../src/engine/profile/plan-searches.js";
import {
  replaceDeadSearches,
  replaceRejectedSearches,
  restartClocks,
} from "../../src/engine/replace-searches.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import { batchOf, delivery } from "../helpers/engine-batch.js";
import { type LeadSeed, seedLead } from "../helpers/engine-leads.js";
import {
  memorySource,
  newSignal,
  phraseQuery,
  resetEngine,
  seedReadySubscriber,
  type Subscriber,
} from "../helpers/engine-source.js";

const { mockReportError, mockReportMessage } = vi.hoisted(() => ({
  mockReportError: vi.fn(),
  mockReportMessage: vi.fn(),
}));

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
  reportMessage: mockReportMessage,
}));

const START = new Date("2026-06-01T00:00:00.000Z");
const { sources } = memorySource();
const { wrong_role } = RejectionCode;

let product: Subscriber;

function moveTo(days: number): Date {
  const now = new Date(START.getTime() + days * time.ONE_DAY);
  vi.setSystemTime(now);

  return now;
}

function plannerOf(...phrases: string[]) {
  return vi.fn<typeof planSearches>(async () =>
    phrases.map((phrase) => ({
      source: "reddit",
      kind: "asking",
      spec: { type: "phrase", phrase },
    })),
  );
}

async function watch(phrase: string, owner = product): Promise<string> {
  const { query } = await subscribeProduct(phraseQuery(owner, phrase), new Date(), sources);
  return query.id;
}

async function foundBy(queryId: string, seed: LeadSeed = {}, owner = product): Promise<Lead> {
  const lead = await seedLead(owner, { ...seed, grade: { ...seed.grade, queryId } });
  await repositories.productQuery.recordGrades({
    graded: 1,
    leads: 1,
    now: new Date(),
    productId: owner.id,
    queryId,
  });

  return lead;
}

async function reject({ id, organizationId }: Lead): Promise<void> {
  await rejectLead(organizationId, id, null);
}

async function rejectedBy(queryId: string, count: number, owner = product): Promise<Lead[]> {
  const leads = [];

  for (let index = 0; index < count; index += 1) {
    const lead = await foundBy(queryId, {}, owner);
    await reject(lead);
    leads.push(lead);
  }

  return leads;
}

async function replaceWith(...phrases: string[]) {
  const plan = plannerOf(...phrases);
  await replaceRejectedSearches(new Date(), sources, plan);

  return plan;
}

async function watched({ id }: Subscriber = product): Promise<string[]> {
  const subscriptions = await repositories.productQuery.listByProductId(id);

  return subscriptions
    .flatMap(({ droppedAt, query: { spec } }) =>
      droppedAt === null && spec.type === "phrase" ? [spec.phrase] : [],
    )
    .toSorted();
}

async function undo(lead: Lead | undefined): Promise<void> {
  sentJobs.length = 0;
  await undoOutcome(product.organizationId, lead?.id ?? "", "rejected");
  await deliverUndone();
}

async function deliverUndone(): Promise<void> {
  const jobs = sentJobs.splice(0).filter(({ type }) => type === "rejection.changed");
  await consumeEngineBatch(batchOf(...jobs.map((job) => delivery(randomUUID(), job))));
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: START });
  mockReportError.mockClear();
  mockReportMessage.mockClear();
  await resetEngine();
  product = await seedReadySubscriber("founder");
});

afterEach(() => {
  expect(mockReportError).not.toHaveBeenCalled();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("replacing searches with only rejected leads on D1 (integration)", () => {
  it("swaps a search after three rejections, for the organization that rejected alone", async () => {
    const other = await seedReadySubscriber("other");
    const shared = await watch("orbit shared");
    await watch("orbit shared", other);
    await rejectedBy(shared, 2);
    await rejectedBy(shared, 2, other);

    const early = await replaceWith("orbit fresh");
    expect(early).not.toHaveBeenCalled();

    await rejectedBy(shared, 1);
    const plan = await replaceWith("orbit fresh");

    expect(plan.mock.calls.map(([{ id }]) => id)).toEqual([product.id]);
    expect(plan.mock.calls[0]?.[1]).toMatchObject([{ droppedAt: START, queryId: shared }]);
    await expect(watched()).resolves.toEqual(["orbit fresh"]);
    await expect(watched(other)).resolves.toEqual(["orbit shared"]);
  });

  it.each<[string, (queryId: string) => Promise<unknown>]>([
    [
      "found a lead that was written to",
      async (queryId) => foundBy(queryId, { lead: { status: "contacted" } }),
    ],
    [
      "found a lead that was rejected only after it was written to",
      async (queryId) => {
        const { id: leadId } = await foundBy(queryId);
        await recordOutcome(product.organizationId, { leadId, outcome: "contacted" });
        await recordOutcome(product.organizationId, { leadId, outcome: "rejected" });
      },
    ],
    [
      "was added again after those rejections",
      async (queryId) => {
        const target = { productId: product.id, queryId };
        await repositories.productQuery.drop({ ...target, now: moveTo(1) });
        await subscribeProduct(phraseQuery(product, "orbit kept"), moveTo(2), sources);
      },
    ],
    [
      "belongs to an organization that stopped paying",
      async () =>
        prisma.organizationSubscription.update({
          where: { organizationId: product.organizationId },
          data: { status: "canceled" },
        }),
    ],
  ])("keeps a search with three rejected leads that %s", async (_case, arrange) => {
    const kept = await watch("orbit kept");
    await rejectedBy(kept, 3);
    await arrange(kept);

    const plan = await replaceWith("orbit fresh");

    expect(plan).not.toHaveBeenCalled();
    await expect(watched()).resolves.toEqual(["orbit kept"]);
  });

  it("counts a hidden lead neither as rejected nor as one worth keeping the search for", async () => {
    const hiding = await watch("orbit hiding");
    const rejecting = await watch("orbit rejecting");
    const hidden: LeadSeed = { lead: { status: "hidden" } };
    await rejectedBy(hiding, 2);
    await foundBy(hiding, hidden);
    await foundBy(hiding, hidden);
    await rejectedBy(rejecting, 3);
    await foundBy(rejecting, hidden);

    await replaceWith("orbit fresh");

    await expect(watched()).resolves.toEqual(["orbit fresh", "orbit hiding"]);
  });

  it("plans at most once a day for a product, however fast its leads are rejected", async () => {
    await rejectedBy(await watch("orbit first"), 3);
    await replaceWith("orbit second");
    await rejectedBy(await watch("orbit second"), 3);

    await expect(replaceWith("orbit third")).resolves.not.toHaveBeenCalled();
    moveTo(0.99);
    await expect(replaceWith("orbit third")).resolves.not.toHaveBeenCalled();
    await expect(watched()).resolves.toEqual(["orbit second"]);

    moveTo(1);
    await replaceWith("orbit third");
    await expect(watched()).resolves.toEqual(["orbit third"]);
  });

  it("takes two products per tick", async () => {
    const products = [
      product,
      await seedReadySubscriber("second"),
      await seedReadySubscriber("third"),
    ];

    for (const owner of products) {
      await rejectedBy(await watch("orbit shared", owner), 3, owner);
    }

    const first = await replaceWith("orbit fresh");
    const second = await replaceWith("orbit fresh");

    expect([first, second].map(({ mock }) => mock.calls.length)).toEqual([2, 1]);
    await expect(Promise.all(products.map(watched))).resolves.toEqual([
      ["orbit fresh"],
      ["orbit fresh"],
      ["orbit fresh"],
    ]);
  });

  it("keeps a search whose lead was written to, or undone, while the plan was made", async () => {
    const queryId = await watch("orbit kept");
    const [lead] = await rejectedBy(queryId, 3);
    const plan = plannerOf("orbit fresh");
    plan.mockImplementationOnce(async (...input) => {
      await undoOutcome(product.organizationId, lead?.id ?? "", "rejected");
      return plannerOf("orbit fresh")(...input);
    });

    await replaceRejectedSearches(new Date(), sources, plan);

    await expect(watched()).resolves.toEqual(["orbit fresh", "orbit kept"]);
  });

  it("keeps the last search when there is nothing to put in its place", async () => {
    await rejectedBy(await watch("orbit last"), 3);

    await replaceWith();

    await expect(watched()).resolves.toEqual(["orbit last"]);
    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: { productId: product.id, searches: 1 },
    });
  });
});

describe("taking back what a rejection taught on D1 (integration)", () => {
  it("brings the search back in place of one that found nothing yet", async () => {
    const [lead] = await rejectedBy(await watch("orbit shared"), 3);
    moveTo(1);
    await replaceWith("orbit idle", "orbit useful");
    await foundBy(await watch("orbit useful"));

    moveTo(2);
    await undo(lead);

    await expect(watched()).resolves.toEqual(["orbit shared", "orbit useful"]);
    await expect(prisma.lead.findUnique({ where: { id: lead?.id ?? "" } })).resolves.toMatchObject({
      status: "new",
      rejectionCode: null,
    });
  });

  it("brings it back next to its replacements while there is room", async () => {
    const [lead, , , ...others] = await rejectedBy(await watch("orbit shared"), 3);
    expect(others).toEqual([]);
    moveTo(1);
    await replaceWith("orbit useful");
    await foundBy(await watch("orbit useful"));

    await recordOutcome(product.organizationId, { leadId: lead?.id ?? "", outcome: "contacted" });
    await deliverUndone();

    await expect(watched()).resolves.toEqual(["orbit shared", "orbit useful"]);
  });

  it("brings it back only once there are fewer than three rejected leads and room for it", async () => {
    const phrases = Array.from({ length: 8 }, (_, index) => `orbit useful ${String(index)}`);
    const [first, second] = await rejectedBy(await watch("orbit shared"), 4);
    moveTo(1);
    await replaceWith(...phrases);

    await undo(first);
    await expect(watched()).resolves.toEqual(phrases);

    for (const phrase of phrases) {
      await foundBy(await watch(phrase));
    }

    await undo(second);
    await expect(watched()).resolves.toEqual(phrases);
  });

  it("finds the replacement again after a pause of the source moved its start", async () => {
    const phrases = Array.from({ length: 8 }, (_, index) => `orbit idle ${String(index)}`);
    const [lead] = await rejectedBy(await watch("orbit shared"), 3);
    moveTo(1);
    await replaceWith(...phrases);
    moveTo(4);
    await restartClocks();

    await undo(lead);

    await expect(watched()).resolves.toHaveLength(phrases.length);
    await expect(watched()).resolves.toContain("orbit shared");
  });

  it.each([1, 9])(
    "brings back a search that left %i others without a replacement",
    async (count) => {
      const others = Array.from({ length: count }, (_, index) => `orbit other ${String(index)}`);

      for (const phrase of others) {
        await watch(phrase);
      }

      const [lead] = await rejectedBy(await watch("orbit shared"), 3);
      moveTo(1);
      await replaceWith();
      await expect(watched()).resolves.toEqual(others);

      await undo(lead);

      await expect(watched()).resolves.toEqual([...others, "orbit shared"]);
    },
  );

  it("loses no replacement when bringing the search back fails once", async () => {
    const [lead] = await rejectedBy(await watch("orbit shared"), 3);
    moveTo(1);
    await replaceWith("orbit first", "orbit second", "orbit third");
    const failure = new Error("D1 lost");
    vi.spyOn(repositories.productQuery, "subscribe").mockRejectedValueOnce(failure);
    const job = { type: "rejection.changed", leadId: lead?.id ?? "" } as const;
    await undoOutcome(product.organizationId, job.leadId, "rejected");

    await expect(rejectionChangedJob(job)).rejects.toThrow(failure);
    await rejectionChangedJob(job);
    await rejectionChangedJob(job);

    await expect(watched()).resolves.toHaveLength(3);
    await expect(watched()).resolves.toContain("orbit shared");
  });

  it("leaves a search alone that was replaced for finding nothing for a week", async () => {
    const [lead] = await rejectedBy(await watch("orbit dead"), 1);
    const now = moveTo(8);
    await prisma.signalQuery.updateMany({ data: { lastRunAt: now } });
    await replaceDeadSearches(now, sources, plannerOf("orbit fresh"));

    await undo(lead);

    await expect(watched()).resolves.toEqual(["orbit fresh"]);
  });

  it("leaves a search alone that was dropped by hand", async () => {
    const queryId = await watch("orbit removed");
    const [lead] = await rejectedBy(queryId, 1);
    await repositories.productQuery.drop({ now: moveTo(1), productId: product.id, queryId });
    moveTo(2);
    await watch("orbit other");

    await undo(lead);

    await expect(watched()).resolves.toEqual(["orbit other"]);
  });

  it("raises the scores it had lowered, and makes leads of those good enough again", async () => {
    const queryId = await watch("orbit login");
    const role = { person: { role: "Consultant" } };
    const [first] = [await foundBy(queryId, role), await foundBy(queryId, role)];

    for (const { id } of await prisma.lead.findMany()) {
      await rejectLead(product.organizationId, id, wrong_role);
    }

    const lowered = { fit: 80, filterReason: "like_rejected", gradedAt: START };
    const similar = await foundBy(queryId, {
      grade: { intent: 90, score: 78 },
      lead: { topScore: 78 },
      person: { role: "Consultant" },
    });
    await prisma.signalGrade.updateMany({ where: { leadId: similar.id }, data: lowered });
    const { id: signalId } = await prisma.signal.create({
      data: { ...newSignal("missed", { authorHeadline: "Consultant" }), source: "reddit" },
    });
    await prisma.signalGrade.create({
      data: {
        ...lowered,
        intent: 70,
        organizationId: product.organizationId,
        productId: product.id,
        queryId,
        score: 66,
        signalId,
      },
    });
    const missed = { where: { topSignalId: signalId } };
    await expect(prisma.lead.count(missed)).resolves.toBe(0);

    await undo(first);

    await expect(prisma.lead.findFirst(missed)).resolves.toMatchObject({ topScore: 74 });
    await expect(prisma.lead.findUnique({ where: { id: similar.id } })).resolves.toMatchObject({
      topScore: 86,
    });
    await expect(
      prisma.signalGrade.count({ where: { filterReason: "like_rejected" } }),
    ).resolves.toBe(0);
  });

  it("raises the scores again when a reason is changed", async () => {
    const queryId = await watch("orbit login");
    const role = { person: { role: "Consultant" } };
    const rejected = [await foundBy(queryId, role), await foundBy(queryId, role)];

    for (const { id } of rejected) {
      await rejectLead(product.organizationId, id, wrong_role);
    }

    const similar = await foundBy(queryId, {
      grade: { intent: 90, score: 78 },
      lead: { topScore: 78 },
      ...role,
    });
    await prisma.signalGrade.updateMany({
      where: { leadId: similar.id },
      data: { fit: 80, filterReason: "like_rejected", gradedAt: START },
    });
    sentJobs.length = 0;

    await rejectLead(product.organizationId, rejected[0]?.id ?? "", RejectionCode.wrong_location);
    await deliverUndone();

    await expect(prisma.lead.findUnique({ where: { id: similar.id } })).resolves.toMatchObject({
      topScore: 86,
    });
  });

  it("keeps a score lowered while the other rejections still agree", async () => {
    const queryId = await watch("orbit login");
    const role = { person: { role: "Consultant" } };
    const rejected = [
      await foundBy(queryId, role),
      await foundBy(queryId, role),
      await foundBy(queryId, role),
    ];

    for (const { id } of rejected) {
      await rejectLead(product.organizationId, id, wrong_role);
    }

    const similar = await foundBy(queryId, {
      grade: { intent: 90, score: 70 },
      lead: { topScore: 70 },
      ...role,
    });
    await prisma.signalGrade.updateMany({
      where: { leadId: similar.id },
      data: { fit: 80, filterReason: "like_rejected", gradedAt: START },
    });

    await undo(rejected[0]);

    await expect(prisma.lead.findUnique({ where: { id: similar.id } })).resolves.toMatchObject({
      topScore: 78,
    });
  });

  it("changes no search for a lead that is gone or whose post is", async () => {
    await watch("orbit login");
    const lead = await seedLead(product, { signal: null });
    await reject(lead);

    await undo(lead);
    await rejectionChangedJob({ type: "rejection.changed", leadId: "missing" });

    await expect(watched()).resolves.toEqual(["orbit login"]);
  });
});
