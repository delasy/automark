import type { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import { SignalGradeRepository } from "../../src/repositories/signal-grade.repository.js";
import {
  seedLead,
  seedOrganization,
  seedProduct,
  seedQuery,
  seedSignal,
  seedSubscription,
} from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();

const POSTED_AT = new Date("2026-06-01T00:00:00.000Z");
const NOW = new Date("2026-06-02T00:00:00.000Z");
const LATER = new Date("2026-06-03T00:00:00.000Z");
const PENDING = { now: NOW, previewEndsAfter: NOW, postedAfter: POSTED_AT, queryId: "q_1" };

function grades(): SignalGradeRepository {
  return new SignalGradeRepository(d1.client);
}

async function seedCustomer(
  organizationId: string,
  status: "active" | "past_due" = "active",
): Promise<void> {
  await seedOrganization(d1.client, organizationId);
  await seedSubscription(d1.client, organizationId, { status });
}

async function subscribe(
  productId: string,
  organizationId: string,
  data: Partial<Prisma.ProductUncheckedCreateInput> = {},
): Promise<void> {
  await seedProduct(d1.client, productId, organizationId, data);
  await d1.client.productQuery.create({ data: { productId, organizationId, queryId: "q_1" } });
}

async function seedLinkedSignals(ids: readonly string[]): Promise<void> {
  for (const id of ids) {
    await seedSignal(d1.client, id, { postedAt: POSTED_AT });
    await d1.client.querySignal.create({ data: { queryId: "q_1", signalId: id } });
  }
}

async function gradedPairs(): Promise<string[]> {
  const rows = await d1.client.signalGrade.findMany();
  return rows.map(({ productId, signalId }) => `${productId} ${signalId}`).toSorted();
}

async function gradeId(productId: string, signalId: string): Promise<string> {
  const row = await d1.client.signalGrade.findUniqueOrThrow({
    where: { productId_signalId: { productId, signalId } },
  });

  return row.id;
}

beforeEach(async () => {
  await seedCustomer("t_1");
  await seedCustomer("t_2");
  await seedQuery(d1.client, "q_1");
});

describe("SignalGradeRepository.createPending on D1", () => {
  it("creates one row per subscriber and signal, however often it is asked", async () => {
    await seedCustomer("t_late", "past_due");
    await subscribe("p_1", "t_1");
    await subscribe("p_2", "t_late", { status: "ready" });
    await seedLinkedSignals(["s_1", "s_2"]);
    await seedSignal(d1.client, "s_unlinked");
    const signalIds = ["s_1", "s_2", "s_unlinked"];

    await expect(grades().createPending({ ...PENDING, signalIds })).resolves.toBe(4);
    await expect(grades().createPending({ ...PENDING, signalIds })).resolves.toBe(0);

    await expect(gradedPairs()).resolves.toEqual(["p_1 s_1", "p_1 s_2", "p_2 s_1", "p_2 s_2"]);
    await expect(
      d1.client.signalGrade.findUniqueOrThrow({ where: { id: await gradeId("p_2", "s_1") } }),
    ).resolves.toMatchObject({
      organizationId: "t_late",
      queryId: "q_1",
      createdAt: NOW,
      gradedAt: null,
    });
  });

  it("narrows to one product, the given signals and those posted recently enough", async () => {
    await subscribe("p_1", "t_1");
    await subscribe("p_2", "t_2");
    await seedLinkedSignals(["s_1", "s_2"]);
    await seedSignal(d1.client, "s_old", { postedAt: new Date("2026-05-31T23:59:59.999Z") });
    await d1.client.querySignal.create({ data: { queryId: "q_1", signalId: "s_old" } });

    await grades().createPending({ ...PENDING, productId: "p_1" });
    await expect(gradedPairs()).resolves.toEqual(["p_1 s_1", "p_1 s_2"]);

    await grades().createPending({ ...PENDING, signalIds: ["s_2"] });
    await expect(gradedPairs()).resolves.toEqual(["p_1 s_1", "p_1 s_2", "p_2 s_2"]);
  });

  it("takes more signals than one statement can bind", async () => {
    await subscribe("p_1", "t_1");
    const ids = Array.from({ length: 170 }, (_, index) => `s_${String(index)}`);
    await d1.client.signal.createMany({
      data: ids.map((id) => ({
        id,
        source: "reddit" as const,
        externalId: id,
        kind: "asking" as const,
        url: `https://forum.example/${id}`,
        text: "Invented",
        postedAt: POSTED_AT,
      })),
    });
    await d1.client.querySignal.createMany({
      data: ids.map((signalId) => ({ queryId: "q_1", signalId })),
    });

    await expect(grades().createPending({ ...PENDING, signalIds: ids })).resolves.toBe(170);
  });
});

describe("SignalGradeRepository on D1", () => {
  it("lists what was never queued, for the query or for one of its products", async () => {
    await subscribe("p_1", "t_1");
    await subscribe("p_2", "t_2");
    await seedLinkedSignals(["s_1", "s_2"]);
    await grades().createPending(PENDING);
    const queued = await gradeId("p_1", "s_1");

    await grades().markQueued([queued], LATER);

    const unqueued = await grades().listUnqueued({ limit: 10, queryId: "q_1" });
    expect(
      unqueued.map(({ productId, signalId }) => `${productId} ${signalId}`).toSorted(),
    ).toEqual(["p_1 s_2", "p_2 s_1", "p_2 s_2"]);
    await expect(
      grades().listUnqueued({ limit: 10, productId: "p_1", queryId: "q_1" }),
    ).resolves.toEqual([{ id: await gradeId("p_1", "s_2"), productId: "p_1", signalId: "s_2" }]);
  });

  it("lists one product's unsent grades before the next one's, even when they are newer", async () => {
    await subscribe("p_1", "t_1");
    await subscribe("p_2", "t_2");
    await seedLinkedSignals(["s_1", "s_2"]);
    await grades().createPending({ ...PENDING, productId: "p_2" });
    await grades().createPending({ ...PENDING, now: LATER, productId: "p_1" });

    const unqueued = await grades().listUnqueued({ limit: 2, queryId: "q_1" });

    expect(unqueued.map(({ productId }) => productId)).toEqual(["p_1", "p_1"]);
  });

  it("releases a queued grade to be sent again, but not one that is graded", async () => {
    await subscribe("p_1", "t_1");
    await seedLinkedSignals(["s_1", "s_2", "s_3"]);
    await grades().createPending(PENDING);
    const [pending, graded, other] = [
      await gradeId("p_1", "s_1"),
      await gradeId("p_1", "s_2"),
      await gradeId("p_1", "s_3"),
    ];
    await grades().markQueued([pending, graded, other], NOW);
    await grades().complete(graded, { gradedAt: NOW });

    await grades().release([pending, graded]);

    await expect(
      d1.client.signalGrade.findMany({ where: { queuedAt: null }, select: { id: true } }),
    ).resolves.toEqual([{ id: pending }]);
  });

  it("releases the grades queued by a given time that are still ungraded", async () => {
    await subscribe("p_1", "t_1");
    await seedLinkedSignals(["s_1", "s_2", "s_3"]);
    await grades().createPending(PENDING);
    const [overdue, graded, recent] = [
      await gradeId("p_1", "s_1"),
      await gradeId("p_1", "s_2"),
      await gradeId("p_1", "s_3"),
    ];
    await grades().markQueued([overdue, graded], NOW);
    await grades().markQueued([recent], LATER);
    await grades().complete(graded, { gradedAt: NOW });

    await grades().releaseOverdue(NOW);

    await expect(
      d1.client.signalGrade.findMany({ where: { queuedAt: null }, select: { id: true } }),
    ).resolves.toEqual([{ id: overdue }]);
  });

  it("completes a grade once, after which it is no longer ungraded", async () => {
    await subscribe("p_1", "t_1");
    await seedLinkedSignals(["s_1", "s_2"]);
    await grades().createPending(PENDING);
    const id = await gradeId("p_1", "s_1");
    const result = {
      gradedAt: NOW,
      fit: 80,
      intent: 90,
      kind: "hiring",
      score: 86,
      whyNow: "Asked today",
    } as const;

    await expect(grades().complete(id, result)).resolves.toBe(true);
    await expect(
      grades().complete(id, { gradedAt: LATER, filterReason: "too late" }),
    ).resolves.toBe(false);

    await expect(d1.client.signalGrade.findUnique({ where: { id } })).resolves.toMatchObject({
      ...result,
      filterReason: null,
    });
    await expect(grades().listUngraded("p_1", ["s_1", "s_2"])).resolves.toMatchObject([
      { signalId: "s_2", signal: { id: "s_2", text: "Invented post s_2" } },
    ]);
  });

  it("lists a product's scored grades without a lead until they are linked to one", async () => {
    await subscribe("p_1", "t_1");
    await subscribe("p_2", "t_2");
    await seedLinkedSignals(["s_1", "s_2", "s_3", "s_4", "s_5"]);
    await grades().createPending(PENDING);
    await seedLead(d1.client, "l_1", { organizationId: "t_1", productId: "p_1" });
    await seedLead(d1.client, "l_2", { organizationId: "t_1", productId: "p_1" });
    const scored = [
      ["p_1", "s_1", 70],
      ["p_1", "s_2", 69],
      ["p_1", "s_3", 90],
      ["p_1", "s_5", 95],
      ["p_2", "s_1", 80],
    ] as const;

    for (const [productId, signalId, score] of scored) {
      await grades().complete(await gradeId(productId, signalId), { gradedAt: NOW, score });
    }

    const wanted = { minScore: 70, productId: "p_1", signalIds: ["s_1", "s_2", "s_3", "s_4"] };
    const unlinked = await grades().listUnlinked(wanted);
    expect(unlinked.map(({ score, signal }) => [signal.id, score]).toSorted()).toEqual([
      ["s_1", 70],
      ["s_3", 90],
    ]);

    await grades().linkToLead([await gradeId("p_1", "s_1")], "l_1");
    await grades().linkToLead(
      unlinked.map(({ id }) => id),
      "l_2",
    );

    await expect(grades().listUnlinked(wanted)).resolves.toEqual([]);
    const linked = await grades().listByLeadIds(["l_1", "l_2"]);
    expect(linked.map(({ leadId, signalId }) => [signalId, leadId])).toEqual([
      ["s_3", "l_2"],
      ["s_1", "l_1"],
    ]);
  });

  it("lists passing grades of any product that got no lead in time, oldest first", async () => {
    await subscribe("p_1", "t_1");
    await subscribe("p_2", "t_2");
    const ids = ["s_1", "s_2", "s_3", "s_4", "s_5", "s_6"];
    await seedLinkedSignals(ids);
    await grades().createPending(PENDING);
    await seedLead(d1.client, "l_1", { organizationId: "t_1", productId: "p_1" });
    const results = [
      ["p_1", "s_1", { gradedAt: LATER, score: 70 }],
      ["p_2", "s_1", { gradedAt: NOW, score: 90 }],
      ["p_1", "s_2", { gradedAt: NOW, score: 69 }],
      ["p_1", "s_3", { gradedAt: NOW, score: 90, leadId: "l_1" }],
      ["p_1", "s_4", { gradedAt: NOW, filterReason: "job_ad" }],
      ["p_1", "s_5", { gradedAt: new Date(LATER.getTime() + 1), score: 90 }],
      ["p_1", "s_6", { gradedAt: new Date(NOW.getTime() - 1), score: 90 }],
    ] as const;

    for (const [productId, signalId, result] of results) {
      await grades().complete(await gradeId(productId, signalId), result);
    }

    const list = async (limit: number) =>
      grades().listWithoutLead({ gradedAfter: NOW, gradedBefore: LATER, limit, minScore: 70 });
    const [older, newer] = [
      { id: await gradeId("p_2", "s_1"), productId: "p_2", signalId: "s_1" },
      { id: await gradeId("p_1", "s_1"), productId: "p_1", signalId: "s_1" },
    ];

    await expect(list(10)).resolves.toEqual([older, newer]);
    await expect(list(1)).resolves.toEqual([older]);
  });

  it("counts what a product found, what is graded and what still has to become a lead", async () => {
    await subscribe("p_1", "t_1");
    await subscribe("p_2", "t_2");
    await expect(grades().countByProductId({ minScore: 70, productId: "p_1" })).resolves.toEqual({
      found: 0,
      graded: 0,
      withoutLead: 0,
    });
    await seedLinkedSignals(["s_1", "s_2", "s_3", "s_4"]);
    await grades().createPending(PENDING);
    await seedLead(d1.client, "l_1", { organizationId: "t_1", productId: "p_1" });

    for (const [signalId, score] of [
      ["s_1", 70],
      ["s_2", 69],
      ["s_3", 90],
    ] as const) {
      await grades().complete(await gradeId("p_1", signalId), { gradedAt: NOW, score });
    }

    await grades().linkToLead([await gradeId("p_1", "s_3")], "l_1");

    await expect(grades().countByProductId({ minScore: 70, productId: "p_1" })).resolves.toEqual({
      found: 4,
      graded: 3,
      withoutLead: 1,
    });
  });

  it("lists the grades behind the given leads, highest score first", async () => {
    await subscribe("p_1", "t_1");
    await seedLinkedSignals(["s_1", "s_2", "s_3", "s_4"]);
    await grades().createPending(PENDING);

    for (const id of ["l_1", "l_2", "l_other"]) {
      await seedLead(d1.client, id, { organizationId: "t_1", productId: "p_1" });
    }

    const scored = [
      ["s_1", "l_1", undefined],
      ["s_2", "l_1", 75],
      ["s_3", "l_2", 90],
      ["s_4", "l_other", 95],
    ] as const;

    for (const [signalId, leadId, score] of scored) {
      await grades().complete(await gradeId("p_1", signalId), { gradedAt: NOW, leadId, score });
    }

    const listed = await grades().listByLeadIds(["l_1", "l_2"]);

    expect(listed.map(({ signal, score }) => [signal.id, score])).toEqual([
      ["s_3", 90],
      ["s_2", 75],
      ["s_1", null],
    ]);
  });

  it("lists the grades filtered for one reason, latest first, until they are weighed again", async () => {
    await subscribe("p_1", "t_1");
    await subscribe("p_2", "t_2");
    await seedLinkedSignals(["s_1", "s_2", "s_3"]);
    await grades().createPending(PENDING);
    const filtered = { filterReason: "like_rejected", score: 60 };

    await grades().complete(await gradeId("p_1", "s_1"), { ...filtered, gradedAt: NOW });
    await grades().complete(await gradeId("p_1", "s_2"), { ...filtered, gradedAt: LATER });
    await grades().complete(await gradeId("p_1", "s_3"), { filterReason: "own", gradedAt: NOW });
    await grades().complete(await gradeId("p_2", "s_1"), { ...filtered, gradedAt: NOW });
    const list = async (limit = 10) => {
      const wanted = { filterReason: "like_rejected", limit, productId: "p_1" };
      return (await grades().listByFilterReason(wanted)).map(({ signal }) => signal.id);
    };

    await expect(list()).resolves.toEqual(["s_2", "s_1"]);
    await expect(list(1)).resolves.toEqual(["s_2"]);

    const id = await gradeId("p_1", "s_2");
    await grades().reweigh(id, { filterReason: null, score: 80 });

    await expect(list()).resolves.toEqual(["s_1"]);
    await expect(d1.client.signalGrade.findUniqueOrThrow({ where: { id } })).resolves.toMatchObject(
      { filterReason: null, gradedAt: LATER, score: 80 },
    );
  });

  it("names the search that found a signal for a product", async () => {
    await subscribe("p_1", "t_1");
    await seedLinkedSignals(["s_1"]);
    await grades().createPending(PENDING);

    await expect(grades().findQueryId("p_1", "s_1")).resolves.toBe("q_1");
    await expect(grades().findQueryId("p_2", "s_1")).resolves.toBeNull();
  });

  it("deletes old grades without a lead, but not the one behind a lead's best signal", async () => {
    for (const productId of ["p_low", "p_late", "p_ungraded", "p_lead", "p_unlinked"]) {
      await seedCustomer(`t_${productId}`);
      await subscribe(productId, `t_${productId}`);
    }

    await seedLinkedSignals(["s_1", "s_2"]);
    await grades().createPending(PENDING);
    await seedLead(d1.client, "l_1", { organizationId: "t_p_lead", productId: "p_lead" });
    await seedLead(
      d1.client,
      "l_2",
      { organizationId: "t_p_unlinked", productId: "p_unlinked" },
      { topSignalId: "s_1" },
    );
    await grades().complete(await gradeId("p_low", "s_1"), { gradedAt: NOW, score: 10 });
    await grades().complete(await gradeId("p_low", "s_2"), { gradedAt: NOW, score: 10 });
    await grades().complete(await gradeId("p_late", "s_1"), { gradedAt: LATER, score: 10 });
    await grades().complete(await gradeId("p_lead", "s_1"), { gradedAt: NOW, leadId: "l_1" });
    await grades().complete(await gradeId("p_unlinked", "s_1"), { gradedAt: NOW, score: 90 });
    const before = await gradedPairs();

    await expect(grades().deleteWithoutLead(LATER, 1)).resolves.toBe(1);
    await expect(grades().deleteWithoutLead(LATER, 10)).resolves.toBe(1);

    await expect(gradedPairs()).resolves.toEqual(
      before.filter((pair) => !pair.startsWith("p_low ")),
    );
  });
});
