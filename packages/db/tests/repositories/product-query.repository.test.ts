import { beforeEach, describe, expect, it } from "vitest";
import { ProductQueryRepository } from "../../src/repositories/product-query.repository.js";
import { seedProduct, seedQuery, seedTeam } from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();

const FIRST = new Date("2026-06-01T00:00:00.000Z");
const SECOND = new Date("2026-06-02T00:00:00.000Z");
const THIRD = new Date("2026-06-03T00:00:00.000Z");
const PAIR = { productId: "p_1", queryId: "q_1" };

function subscriptions(): ProductQueryRepository {
  return new ProductQueryRepository(d1.client);
}

beforeEach(async () => {
  await seedTeam(d1.client, "t_1");
  await seedProduct(d1.client, "p_1", "t_1");
  await seedQuery(d1.client, "q_1");
});

describe("ProductQueryRepository on D1", () => {
  it("subscribes once, drops once and revives a dropped subscription", async () => {
    await subscriptions().subscribe({ ...PAIR, teamId: "t_1", now: FIRST });
    await subscriptions().subscribe({ ...PAIR, teamId: "t_1", now: SECOND });

    const [live, ...others] = await subscriptions().listByProductId("p_1");
    expect(others).toEqual([]);
    expect(live).toMatchObject({
      ...PAIR,
      droppedAt: null,
      subscribedAt: FIRST,
      query: { id: "q_1", spec: { type: "phrase", phrase: "q_1" } },
    });

    await expect(subscriptions().drop({ ...PAIR, now: SECOND })).resolves.toBe(true);
    await expect(subscriptions().drop({ ...PAIR, now: THIRD })).resolves.toBe(false);
    await expect(subscriptions().listByProductId("p_1")).resolves.toMatchObject([
      { droppedAt: SECOND },
    ]);

    await subscriptions().subscribe({ ...PAIR, teamId: "t_1", now: THIRD });
    await expect(subscriptions().listByProductId("p_1")).resolves.toMatchObject([
      { id: live?.id, droppedAt: null, subscribedAt: THIRD },
    ]);
  });

  it("adds up grades and moves the last lead only when there was one", async () => {
    await subscriptions().subscribe({ ...PAIR, teamId: "t_1", now: FIRST });

    await subscriptions().recordGrades({ ...PAIR, graded: 5, leads: 2, now: SECOND });
    await subscriptions().recordGrades({ ...PAIR, graded: 3, leads: 0, now: THIRD });

    await expect(subscriptions().listByProductId("p_1")).resolves.toMatchObject([
      { gradedCount: 8, leadCount: 2, lastLeadAt: SECOND },
    ]);
  });
});
