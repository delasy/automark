import type { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  TeamSubscriptionRepository,
  type TeamSubscription,
} from "../../src/repositories/team-subscription.repository.js";
import { seedTeam } from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();

const EVENT_AT = new Date("2026-05-01T12:00:00.000Z");
const EARLIER = new Date("2026-05-01T11:00:00.000Z");
const LATER = new Date("2026-05-01T13:00:00.000Z");

function subscriptions(): TeamSubscriptionRepository {
  return new TeamSubscriptionRepository(d1.client);
}

async function seedSubscription(
  teamId: string,
  data: Partial<Prisma.TeamSubscriptionUncheckedCreateInput> = {},
): Promise<string> {
  await seedTeam(d1.client, teamId);
  const row = await d1.client.teamSubscription.create({
    data: {
      id: `sub_${teamId}`,
      teamId,
      plan: "team",
      status: "active",
      paddleSubscriptionId: `paddle_${teamId}`,
      ...data,
    },
  });

  return row.id;
}

async function stored(id: string): Promise<TeamSubscription> {
  return d1.client.teamSubscription.findUniqueOrThrow({ where: { id } });
}

describe("TeamSubscriptionRepository on D1", () => {
  it("creates one subscription per team and finds it by team or Paddle id", async () => {
    await seedTeam(d1.client, "t_1");

    const created = await subscriptions().create({
      teamId: "t_1",
      plan: "solo",
      status: "trialing",
      paddleSubscriptionId: "paddle_1",
    });
    await expect(
      subscriptions().create({
        teamId: "t_1",
        plan: "team",
        status: "active",
        paddleSubscriptionId: "paddle_2",
      }),
    ).rejects.toThrow(/unique constraint/i);

    expect(created).toMatchObject({
      teamId: "t_1",
      billingInterval: "month",
      pendingCancel: false,
    });
    await expect(subscriptions().findByTeamId("t_1")).resolves.toEqual(created);
    await expect(subscriptions().findByPaddleSubscriptionId("paddle_1")).resolves.toEqual(created);
    await expect(subscriptions().findByTeamId("t_none")).resolves.toBeNull();
    await expect(subscriptions().update(created.id, { plan: "team" })).resolves.toMatchObject({
      plan: "team",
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

  it("deletes a team's subscription and leaves other teams' subscriptions alone", async () => {
    await seedSubscription("t_1");
    const kept = await seedSubscription("t_kept");

    await subscriptions().deleteByTeamId("t_1");

    await expect(subscriptions().findByTeamId("t_1")).resolves.toBeNull();
    await expect(stored(kept)).resolves.toMatchObject({ teamId: "t_kept" });
  });

  it("lists the pending changes due by a cutoff, earliest first", async () => {
    await seedSubscription("t_0", { pendingPlan: "solo", pendingEffectiveAt: EVENT_AT });
    await seedSubscription("t_89", { pendingPlan: "team", pendingEffectiveAt: EARLIER });
    await seedSubscription("t_late", { pendingPlan: "team", pendingEffectiveAt: LATER });

    const due = await subscriptions().listDuePendingChanges(EVENT_AT);

    expect(due.map((row) => row.teamId)).toEqual(["t_89", "t_0"]);
  });
});
