import type { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  OrganizationSubscriptionRepository,
  type OrganizationSubscription,
} from "../../src/repositories/organization-subscription.repository.js";
import { seedOrganization } from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();

const EVENT_AT = new Date("2026-05-01T12:00:00.000Z");
const EARLIER = new Date("2026-05-01T11:00:00.000Z");
const LATER = new Date("2026-05-01T13:00:00.000Z");

function subscriptions(): OrganizationSubscriptionRepository {
  return new OrganizationSubscriptionRepository(d1.client);
}

async function seedSubscription(
  organizationId: string,
  data: Partial<Prisma.OrganizationSubscriptionUncheckedCreateInput> = {},
): Promise<string> {
  await seedOrganization(d1.client, organizationId);
  const row = await d1.client.organizationSubscription.create({
    data: {
      id: `sub_${organizationId}`,
      organizationId,
      plan: "organization",
      status: "active",
      paddleSubscriptionId: `paddle_${organizationId}`,
      ...data,
    },
  });

  return row.id;
}

async function stored(id: string): Promise<OrganizationSubscription> {
  return d1.client.organizationSubscription.findUniqueOrThrow({ where: { id } });
}

describe("OrganizationSubscriptionRepository on D1", () => {
  it("creates one subscription per organization and finds it by organization or Paddle id", async () => {
    await seedOrganization(d1.client, "t_1");

    const created = await subscriptions().create({
      organizationId: "t_1",
      plan: "solo",
      status: "trialing",
      paddleSubscriptionId: "paddle_1",
    });
    await expect(
      subscriptions().create({
        organizationId: "t_1",
        plan: "organization",
        status: "active",
        paddleSubscriptionId: "paddle_2",
      }),
    ).rejects.toThrow(/unique constraint/i);

    expect(created).toMatchObject({
      organizationId: "t_1",
      billingInterval: "month",
      pendingCancel: false,
    });
    await expect(subscriptions().findByOrganizationId("t_1")).resolves.toEqual(created);
    await expect(subscriptions().findByPaddleSubscriptionId("paddle_1")).resolves.toEqual(created);
    await expect(subscriptions().findByOrganizationId("t_none")).resolves.toBeNull();
    await expect(
      subscriptions().update(created.id, { plan: "organization" }),
    ).resolves.toMatchObject({
      plan: "organization",
    });
  });

  it("fills the pending slot only while empty and clears it only while filled", async () => {
    const id = await seedSubscription("t_1");
    const pending = { pendingPlan: "business" as const, pendingEffectiveAt: LATER };
    const cleared = { pendingPlan: null, pendingEffectiveAt: null };

    await expect(subscriptions().updateWhilePendingFilled(id, cleared)).resolves.toBe(false);
    await expect(subscriptions().updateWhilePendingEmpty(id, pending)).resolves.toBe(true);
    await expect(
      subscriptions().updateWhilePendingEmpty(id, {
        pendingPlan: "solo",
        pendingEffectiveAt: EARLIER,
      }),
    ).resolves.toBe(false);
    await expect(stored(id)).resolves.toMatchObject(pending);

    await expect(subscriptions().updateWhilePendingFilled(id, cleared)).resolves.toBe(true);
    await expect(stored(id)).resolves.toMatchObject(cleared);
  });

  it("applies a status change only from the status read and for an event newer than the watermark", async () => {
    const fresh = await seedSubscription("t_fresh");
    const watermarked = await seedSubscription("t_mark", { lastPaddleEventAt: EVENT_AT });
    const toPastDue = { status: "past_due" as const, lastPaddleEventAt: EVENT_AT };

    await expect(
      subscriptions().updateIfStatusAndEventNewer(fresh, "trialing", EVENT_AT, toPastDue),
    ).resolves.toBe(false);
    await expect(
      subscriptions().updateIfStatusAndEventNewer(fresh, "active", EVENT_AT, toPastDue),
    ).resolves.toBe(true);
    await expect(
      subscriptions().updateIfStatusAndEventNewer(watermarked, "active", EVENT_AT, toPastDue),
    ).resolves.toBe(false);
    await expect(
      subscriptions().updateIfStatusAndEventNewer(watermarked, "active", LATER, {
        status: "past_due",
        lastPaddleEventAt: LATER,
      }),
    ).resolves.toBe(true);
    await expect(stored(watermarked)).resolves.toMatchObject({
      status: "past_due",
      lastPaddleEventAt: LATER,
    });
  });

  it("applies an event unless a newer one already moved the watermark, redeliveries included", async () => {
    const id = await seedSubscription("t_1");

    await expect(
      subscriptions().updateIfNoNewerEvent(id, EVENT_AT, { lastPaddleEventAt: EVENT_AT }),
    ).resolves.toBe(true);
    await expect(
      subscriptions().updateIfNoNewerEvent(id, EVENT_AT, { plan: "business" }),
    ).resolves.toBe(true);
    await expect(subscriptions().updateIfNoNewerEvent(id, EARLIER, { plan: "solo" })).resolves.toBe(
      false,
    );
    await expect(stored(id)).resolves.toMatchObject({
      plan: "business",
      lastPaddleEventAt: EVENT_AT,
    });
  });

  it("writes only while updatedAt is as read, and moves updatedAt on", async () => {
    const id = await seedSubscription("t_1", { updatedAt: EARLIER });
    const read = await stored(id);

    await expect(
      subscriptions().updateIfUnchanged(id, read.updatedAt, { plan: "solo" }),
    ).resolves.toBe(true);
    const written = await stored(id);
    await expect(
      subscriptions().updateIfUnchanged(id, read.updatedAt, { plan: "business" }),
    ).resolves.toBe(false);

    expect(read.updatedAt).toEqual(EARLIER);
    expect(written.plan).toBe("solo");
    expect(written.updatedAt.getTime()).toBeGreaterThan(EARLIER.getTime());
  });

  it("deletes an organization's subscription and leaves other organizations' subscriptions alone", async () => {
    await seedSubscription("t_1");
    const kept = await seedSubscription("t_kept");

    await subscriptions().deleteByOrganizationId("t_1");

    await expect(subscriptions().findByOrganizationId("t_1")).resolves.toBeNull();
    await expect(stored(kept)).resolves.toMatchObject({ organizationId: "t_kept" });
  });

  it("lists the pending changes due by a cutoff, earliest first", async () => {
    await seedSubscription("t_0", { pendingPlan: "solo", pendingEffectiveAt: EVENT_AT });
    await seedSubscription("t_89", { pendingPlan: "organization", pendingEffectiveAt: EARLIER });
    await seedSubscription("t_late", { pendingPlan: "organization", pendingEffectiveAt: LATER });

    const due = await subscriptions().listDuePendingChanges(EVENT_AT);

    expect(due.map((row) => row.organizationId)).toEqual(["t_89", "t_0"]);
  });
});
