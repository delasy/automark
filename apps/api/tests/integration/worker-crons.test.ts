import { time } from "@automark/shared/constants";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadWorker, runScheduled } from "../helpers/worker-runtime.js";

const { mockReportError } = vi.hoisted(() => ({ mockReportError: vi.fn() }));

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
}));

vi.mock("@paddle/paddle-node-sdk", async (importOriginal) => {
  const offline = async (): Promise<never> => {
    throw new Error("Paddle is out of reach of the cron integration tests");
  };

  return {
    ...(await importOriginal<typeof import("@paddle/paddle-node-sdk")>()),
    Paddle: class {
      public prices = { list: offline };
      public subscriptions = { cancel: offline, get: offline, update: offline };
    },
  };
});

const worker = await loadWorker();
const { prisma } = await import("@automark/db");

const EVERY_FIVE_MINUTES = "*/5 * * * *";
const LONG_AGO = new Date("2000-01-01T00:00:00.000Z");

const tag = randomUUID().slice(0, 8);
const userIds: string[] = [];
const teamIds: string[] = [];

let ownerId: string;

async function seedUser(email: string): Promise<string> {
  const user = await prisma.user.create({
    data: { id: randomUUID(), email, name: "Cron Member", emailVerified: true },
  });
  userIds.push(user.id);

  return user.id;
}

async function seedTeam(
  name: string,
  owner: string,
  members: readonly string[] = [],
): Promise<string> {
  const team = await prisma.team.create({
    data: {
      name,
      slug: `worker-crons-${randomUUID().slice(0, 12)}`,
      members: {
        create: [
          { userId: owner, role: "owner" },
          ...members.map((userId) => ({ userId, role: "member" as const })),
        ],
      },
    },
  });
  teamIds.push(team.id);

  return team.id;
}

beforeAll(async () => {
  ownerId = await seedUser(`worker-crons-${tag}@example.com`);
});

afterAll(async () => {
  await prisma.teamSubscription.deleteMany({ where: { teamId: { in: teamIds } } });
  await prisma.team.deleteMany({ where: { id: { in: teamIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

beforeEach(() => {
  mockReportError.mockClear();
});

describe("Worker five-minute cron on D1 (integration)", () => {
  it("clears a due pending plan change the canceled subscription can no longer take", async () => {
    const subscription = await prisma.teamSubscription.create({
      data: {
        teamId: await seedTeam("Worker Crons Canceled", ownerId),
        plan: "team",
        paddleSubscriptionId: `sub_worker_${randomUUID()}`,
        status: "canceled",
        pendingPlan: "solo",
        pendingEffectiveAt: LONG_AGO,
      },
    });

    await runScheduled(worker, EVERY_FIVE_MINUTES);

    expect(
      await prisma.teamSubscription.findUniqueOrThrow({ where: { id: subscription.id } }),
    ).toMatchObject({
      plan: "team",
      status: "canceled",
      pendingPlan: null,
      pendingBillingInterval: null,
      pendingCancel: false,
      pendingEffectiveAt: null,
    });
  });

  it("drops a due downgrade the team outgrew and reports it", async () => {
    const memberId = await seedUser(`worker-crons-member-${tag}@example.com`);
    const outgrownTeamId = await seedTeam("Worker Crons Outgrown", ownerId, [memberId]);
    const subscription = await prisma.teamSubscription.create({
      data: {
        teamId: outgrownTeamId,
        plan: "team",
        paddleSubscriptionId: `sub_worker_${randomUUID()}`,
        status: "active",
        pendingPlan: "solo",
        pendingEffectiveAt: LONG_AGO,
      },
    });
    await runScheduled(worker, EVERY_FIVE_MINUTES);

    expect(
      await prisma.teamSubscription.findUniqueOrThrow({ where: { id: subscription.id } }),
    ).toMatchObject({ plan: "team", pendingPlan: null, pendingEffectiveAt: null });
    expect(mockReportError).toHaveBeenCalledWith(
      new Error("Scheduled downgrade dropped: the team does not fit the plan"),
      {
        extra: expect.objectContaining({
          phase: "team_plan_pending_drop",
          teamId: outgrownTeamId,
          plan: "solo",
          currentPlan: "team",
        }),
      },
    );
  });

  it("keeps a cancellation the lookahead found until it takes effect", async () => {
    const effectiveAt = new Date(Date.now() + 30 * time.ONE_MINUTE);
    const subscription = await prisma.teamSubscription.create({
      data: {
        teamId: await seedTeam("Worker Crons Cancelling", ownerId),
        plan: "team",
        paddleSubscriptionId: `sub_worker_${randomUUID()}`,
        status: "active",
        pendingCancel: true,
        pendingEffectiveAt: effectiveAt,
      },
    });

    await runScheduled(worker, EVERY_FIVE_MINUTES);

    expect(
      await prisma.teamSubscription.findUniqueOrThrow({ where: { id: subscription.id } }),
    ).toMatchObject({ status: "active", pendingCancel: true, pendingEffectiveAt: effectiveAt });
  });
});
