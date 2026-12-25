import { describe, expect, it } from "vitest";
import { EngineAccessRepository } from "../../src/repositories/engine-access.repository.js";
import {
  seedLead,
  seedOrganization,
  seedProduct,
  seedQuery,
  seedSubscription,
} from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();
const NOW = new Date("2026-06-02T12:00:00.000Z");
const LATER = new Date(NOW.getTime() + 60_000);

function access(): EngineAccessRepository {
  return new EngineAccessRepository(d1.client);
}

describe("EngineAccessRepository on D1", () => {
  it("says what a product may spend on", async () => {
    await seedOrganization(d1.client, "t_new");
    await seedProduct(d1.client, "p_new", "t_new", {
      onboardingStep: "website",
      previewEndsAt: LATER,
      updatedAt: NOW,
    });
    await seedOrganization(d1.client, "t_paid");
    await seedSubscription(d1.client, "t_paid");
    await seedProduct(d1.client, "p_paid", "t_paid");
    await seedOrganization(d1.client, "t_lapsed");
    await seedSubscription(d1.client, "t_lapsed", { status: "canceled" });
    await seedProduct(d1.client, "p_lapsed", "t_lapsed");

    for (const productId of ["p_new", "p_paid"]) {
      const organizationId = productId.replace("p_", "t_");
      await seedLead(d1.client, `l_${productId}`, { organizationId, productId });
    }

    const hidden = { status: "hidden" } as const;
    await seedLead(d1.client, "l_hidden", { organizationId: "t_new", productId: "p_new" }, hidden);

    await expect(access().ofProduct("p_new")).resolves.toEqual({
      hasNeverPaid: true,
      isOnboarding: true,
      isPaying: false,
      leadCount: 1,
      organizationId: "t_new",
      previewEndsAt: LATER,
      productId: "p_new",
      updatedAt: NOW,
    });
    await expect(access().ofProduct("p_paid")).resolves.toMatchObject({
      hasNeverPaid: false,
      isOnboarding: false,
      isPaying: true,
      leadCount: 0,
      previewEndsAt: null,
    });
    await expect(access().ofProduct("p_lapsed")).resolves.toMatchObject({
      hasNeverPaid: false,
      isPaying: false,
    });
  });

  it("knows no product, lead or subscriber of a deleted organization", async () => {
    await seedOrganization(d1.client, "t_1", { deletedAt: NOW });
    await seedSubscription(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1");
    await seedLead(d1.client, "l_1", { organizationId: "t_1", productId: "p_1" });
    await seedQuery(d1.client, "q_1");
    await d1.client.productQuery.create({
      data: { organizationId: "t_1", productId: "p_1", queryId: "q_1" },
    });

    await expect(access().ofProduct("p_1")).resolves.toBeNull();
    await expect(access().ofLead("l_1")).resolves.toBeNull();
    await expect(access().ofLead("l_unknown")).resolves.toBeNull();
    await expect(access().ofQuery({ previewEndsAfter: NOW, queryId: "q_1" })).resolves.toEqual([]);
  });

  it("counts the leads found before a lead", async () => {
    await seedOrganization(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1");
    const owner = { organizationId: "t_1", productId: "p_1" };
    await seedLead(d1.client, "l_c", owner, { createdAt: LATER });
    await seedLead(d1.client, "l_b", owner, { createdAt: NOW });
    await seedLead(d1.client, "l_a", owner, { createdAt: NOW });

    const counts = await Promise.all(
      ["l_a", "l_b", "l_c"].map(async (id) => (await access().ofLead(id))?.leadCount),
    );
    expect(counts).toEqual([0, 1, 2]);
  });

  it("lists who a search runs for: paying first, then the preview that ends first", async () => {
    await seedQuery(d1.client, "q_1");
    const subscribe = async (
      name: string,
      product: Parameters<typeof seedProduct>[3],
      droppedAt: Date | null = null,
    ) => {
      await seedOrganization(d1.client, `t_${name}`);
      await seedProduct(d1.client, `p_${name}`, `t_${name}`, product);
      await d1.client.productQuery.create({
        data: { organizationId: `t_${name}`, productId: `p_${name}`, queryId: "q_1", droppedAt },
      });
    };
    await subscribe("late", { previewEndsAt: new Date(LATER.getTime() + 1) });
    await subscribe("early", { previewEndsAt: LATER });
    await subscribe("ended", { previewEndsAt: NOW });
    await subscribe("never", {});
    await subscribe("dropped", { previewEndsAt: LATER }, NOW);
    await subscribe("paused", { previewEndsAt: LATER, status: "paused" });
    await subscribe("lapsed", { previewEndsAt: LATER });
    await seedSubscription(d1.client, "t_lapsed", { status: "canceled" });
    await subscribe("paying", {});
    await seedSubscription(d1.client, "t_paying");

    const subscribers = await access().ofQuery({ previewEndsAfter: NOW, queryId: "q_1" });
    expect(subscribers.map(({ productId }) => productId)).toEqual([
      "p_paying",
      "p_early",
      "p_late",
    ]);
  });
});
