import { time } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadWorker, runScheduled } from "../helpers/worker-runtime.js";

const { mockGetPaddleSubscription, mockReportError } = vi.hoisted(() => ({
  mockGetPaddleSubscription: vi.fn<(id: string) => Promise<unknown>>(),
  mockReportError: vi.fn(),
}));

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
      public subscriptions = {
        cancel: offline,
        get: mockGetPaddleSubscription,
        update: offline,
      };
    },
  };
});

const worker = await loadWorker();
const { prisma } = await import("@huglead/db");

const EVERY_FIVE_MINUTES = "*/5 * * * *";
const LONG_AGO = new Date("2000-01-01T00:00:00.000Z");

const tag = randomUUID().slice(0, 8);
const userIds: string[] = [];
const organizationIds: string[] = [];

let ownerId: string;

async function seedUser(email: string): Promise<string> {
  const user = await prisma.user.create({
    data: { id: randomUUID(), email, name: "Cron Member", emailVerified: true },
  });
  userIds.push(user.id);

  return user.id;
}

async function seedOrganization(name: string, owner: string): Promise<string> {
  const organization = await prisma.organization.create({
    data: {
      name,
      slug: `worker-crons-${randomUUID().slice(0, 12)}`,
      members: { create: [{ userId: owner, role: "owner" }] },
    },
  });
  organizationIds.push(organization.id);

  return organization.id;
}

beforeAll(async () => {
  ownerId = await seedUser(`worker-crons-${tag}@example.com`);
});

afterAll(async () => {
  await prisma.organizationSubscription.deleteMany({
    where: { organizationId: { in: organizationIds } },
  });
  await prisma.organization.deleteMany({ where: { id: { in: organizationIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

beforeEach(() => {
  mockReportError.mockClear();
  mockGetPaddleSubscription.mockReset();
  mockGetPaddleSubscription.mockRejectedValue(new Error("Paddle is out of reach"));
});

describe("Worker five-minute cron on D1 (integration)", () => {
  it("ends access on the date the subscription was cancelled for, even when the webhook got lost", async () => {
    const paddleSubscriptionId = `sub_worker_${randomUUID()}`;
    const subscription = await prisma.organizationSubscription.create({
      data: {
        organizationId: await seedOrganization("Worker Crons Cancelled", ownerId),
        plan: "organization",
        paddleSubscriptionId,
        status: "active",
        pendingCancel: true,
        pendingEffectiveAt: LONG_AGO,
      },
    });
    mockGetPaddleSubscription.mockImplementation(async (id) => {
      if (id !== paddleSubscriptionId) {
        throw new Error("Paddle is out of reach");
      }

      return {
        id,
        customerId: "ctm_worker_crons",
        status: "canceled",
        items: [],
        currentBillingPeriod: null,
        scheduledChange: null,
      };
    });

    await runScheduled(worker, EVERY_FIVE_MINUTES);

    expect(
      await prisma.organizationSubscription.findUniqueOrThrow({ where: { id: subscription.id } }),
    ).toMatchObject({ status: "canceled", pendingCancel: false, pendingEffectiveAt: null });
  });

  it("keeps access until a scheduled cancellation takes effect", async () => {
    const effectiveAt = new Date(Date.now() + 30 * time.ONE_MINUTE);
    const subscription = await prisma.organizationSubscription.create({
      data: {
        organizationId: await seedOrganization("Worker Crons Cancelling", ownerId),
        plan: "organization",
        paddleSubscriptionId: `sub_worker_${randomUUID()}`,
        status: "active",
        pendingCancel: true,
        pendingEffectiveAt: effectiveAt,
      },
    });

    await runScheduled(worker, EVERY_FIVE_MINUTES);

    expect(
      await prisma.organizationSubscription.findUniqueOrThrow({ where: { id: subscription.id } }),
    ).toMatchObject({ status: "active", pendingCancel: true, pendingEffectiveAt: effectiveAt });
  });
});
