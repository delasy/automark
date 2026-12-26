import type { Prisma } from "@huglead/db";
import { avatarLimits, httpStatus, time } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SubscribeInput } from "../../src/engine/subscriptions.js";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import { contextDevToken, runCompletedEvent } from "../helpers/context-dev-webhook.js";
import type { Subscriber } from "../helpers/engine-source.js";
import { installFetchRoutes } from "../helpers/fetch-routes.js";
import { paddleSubscriptionEventBody, signedPaddleDelivery } from "../helpers/paddle-webhook.js";
import { sessionClient, type SessionTestUser } from "../helpers/session-client.js";
import {
  type MonitorService,
  serveMonitor,
  serveMonitorPages,
  serveMonitors,
  serveRun,
} from "../helpers/web-monitors.js";

const { mockGetSession, mockReportError, paddleSdk } = vi.hoisted(() => {
  process.env.BASE_URL = "https://api.huglead.com";
  process.env.CONTEXT_DEV_API_KEY = "context-test-key";
  process.env.PADDLE_ORGANIZATION_PLAN_PRODUCT_ID = "pro_deletion";
  process.env.WEBHOOK_SECRET = "webhook-test-secret";

  return {
    mockGetSession: vi.fn<() => Promise<unknown>>(),
    mockReportError: vi.fn(),
    paddleSdk: {
      prices: { list: vi.fn() },
      subscriptions: {
        cancel: vi.fn<(id: string, options: unknown) => Promise<unknown>>(),
        get: vi.fn<(id: string) => Promise<unknown>>(),
      },
    },
  };
});

vi.mock("../../src/lib/auth.js", () => ({
  auth: {
    api: { getSession: async () => ({ headers: new Headers(), response: await mockGetSession() }) },
    handler: vi.fn(),
  },
}));

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
}));

vi.mock("@paddle/paddle-node-sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@paddle/paddle-node-sdk")>();

  return {
    ...actual,
    Paddle: class {
      public prices = paddleSdk.prices;
      public subscriptions = paddleSdk.subscriptions;
      public webhooks = new actual.Webhooks();

      public constructor() {
        actual.NodeRuntime.initialize();
      }
    },
  };
});

const { app } = await import("../../src/app.js");
const { cronExpressions, runCron } = await import("../../src/cron.js");
const { prisma, repositories } = await import("@huglead/db");
const { dispatchDueQueries } = await import("../../src/engine/dispatcher.js");
const { signalSources } = await import("../../src/engine/sources/registry.js");
const { subscribeProduct } = await import("../../src/engine/subscriptions.js");
const { deletedOrganizationService } = await import("../../src/services/index.js");
const { storageService } = await import("../../src/services/storage.service.js");
const { deliverQueryJobs, gradeJobsOf, phraseQuery, resetEngine, seedSubscriber, storedQuery } =
  await import("../helpers/engine-source.js");
const { removeSeededOrganizations, seedPaidOrganization, seedUser } =
  await import("../helpers/organization-roster.js");

const NOW = new Date();
const PERIOD = { startsAt: "2026-07-01T00:00:00.000000Z", endsAt: "2026-08-01T00:00:00.000000Z" };
const CANCEL_NOW = { effectiveFrom: "immediately" };
const PADDLE_DOWN = new Error("Paddle is down");
const STORAGE_DOWN = new Error("Storage is down");

const web = sessionClient(app, mockGetSession);
const deleteFolder = vi.spyOn(storageService, "deletePublicFolder");

function paddleSubscription(id: string, status: string) {
  return {
    id,
    customerId: "ctm_deletion",
    status,
    items: [],
    currentBillingPeriod: null,
    scheduledChange: null,
  };
}

function subscriptionIdOf(organizationId: string): string {
  return `sub_${organizationId}`;
}

async function join(
  user: SessionTestUser,
  organizationId: string,
  role: "member" | "owner" = "member",
): Promise<void> {
  await prisma.organizationMember.create({ data: { organizationId, userId: user.id, role } });
}

async function seedDeletable() {
  const [organization, other] = await Promise.all([seedPaidOrganization(), seedPaidOrganization()]);
  await join(organization.owner, other.organizationId);

  return { ...organization, subscriptionId: subscriptionIdOf(organization.organizationId) };
}

async function seedDeleted(
  data: Partial<Prisma.OrganizationUncheckedUpdateInput> = {},
): Promise<string> {
  const { organizationId } = await seedPaidOrganization();
  await prisma.organization.update({
    where: { id: organizationId },
    data: { deletedAt: NOW, ...data },
  });

  return organizationId;
}

async function deleteOrganization(user: SessionTestUser, organizationId: string): Promise<void> {
  const res = await web(user, "DELETE", `/organizations/${organizationId}`);
  expect(res.status).toBe(httpStatus.OK);
}

async function runMorningCron(): Promise<void> {
  serveMonitorPages([]);
  await runCron(cronExpressions.everyMorning);
}

async function deliverSubscriptionEvent(
  organizationId: string,
  status: "active" | "canceled",
  occurredAt: Date,
): Promise<void> {
  const res = await app.request(
    "/api/webhooks/paddle",
    signedPaddleDelivery(
      paddleSubscriptionEventBody({
        eventType: status === "canceled" ? "subscription.canceled" : "subscription.updated",
        occurredAt: occurredAt.toISOString(),
        subscriptionId: subscriptionIdOf(organizationId),
        customerId: "ctm_deletion",
        status,
        priceId: "pri_deletion",
        customData: { kind: "organization_plan", organizationId },
        currentBillingPeriod: PERIOD,
        scheduledChange: null,
      }),
    ),
  );

  expect(res.status).toBe(httpStatus.OK);
}

async function stored(organizationId: string) {
  const { deletedAt, logoKey, subscription } = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
    include: { subscription: true },
  });

  return { isDeleted: deletedAt !== null, logoKey, status: subscription?.status };
}

function canceledIds(): string[] {
  return paddleSdk.subscriptions.cancel.mock.calls.map(([id]) => id);
}

function reportedPhases(): unknown[] {
  return mockReportError.mock.calls.map(([, { extra }]) => extra.phase);
}

const FINISHED = { isDeleted: true, logoKey: null, status: "canceled" };

function swept(organizationId: string) {
  return { ...FINISHED, logoKey: `logos/${organizationId}` };
}

async function outlastUploadLinks(organizationId: string): Promise<void> {
  const deletedAt = new Date(Date.now() - avatarLimits.SIGNED_PUT_TTL_SECONDS * time.ONE_SECOND);
  await prisma.organization.update({ where: { id: organizationId }, data: { deletedAt } });
}

beforeEach(async () => {
  installFetchRoutes();
  mockReportError.mockReset();
  deleteFolder.mockReset().mockResolvedValue(undefined);
  paddleSdk.prices.list.mockReset().mockImplementation(async function* () {});
  paddleSdk.subscriptions.cancel
    .mockReset()
    .mockImplementation(async (id) => paddleSubscription(id, "canceled"));
  paddleSdk.subscriptions.get
    .mockReset()
    .mockImplementation(async (id) => paddleSubscription(id, "active"));
  await resetEngine();
  await prisma.organization.deleteMany({ where: { deletedAt: { not: null } } });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await removeSeededOrganizations();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("what follows deleting an organization (integration)", () => {
  it("cancels the subscription and deletes the logo files at once, and the files once more after every upload link ran out", async () => {
    const { organizationId, owner, subscriptionId } = await seedDeletable();
    const folder = `logos/${organizationId}`;

    await deleteOrganization(owner, organizationId);

    await expect(stored(organizationId)).resolves.toEqual(swept(organizationId));
    expect(paddleSdk.subscriptions.cancel.mock.calls).toEqual([[subscriptionId, CANCEL_NOW]]);
    expect(deleteFolder.mock.calls).toEqual([[folder]]);

    await outlastUploadLinks(organizationId);
    await runMorningCron();
    await expect(stored(organizationId)).resolves.toEqual(FINISHED);
    await runMorningCron();

    expect(paddleSdk.subscriptions.cancel).toHaveBeenCalledOnce();
    expect(deleteFolder.mock.calls).toEqual([[folder], [folder]]);
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("tries what failed again every day until it works, also for files that were never made the logo", async () => {
    const { organizationId, owner, subscriptionId } = await seedDeletable();
    const failures = ["organization_delete_subscription_cancel", "organization_delete_logo_files"];
    paddleSdk.subscriptions.cancel.mockRejectedValue(PADDLE_DOWN);
    deleteFolder.mockRejectedValue(STORAGE_DOWN);

    await deleteOrganization(owner, organizationId);
    expect(reportedPhases()).toEqual(failures);

    await runMorningCron();
    expect(reportedPhases()).toEqual([...failures, ...failures]);
    await expect(stored(organizationId)).resolves.toMatchObject({
      isDeleted: true,
      status: "active",
    });

    paddleSdk.subscriptions.cancel.mockResolvedValue(
      paddleSubscription(subscriptionId, "canceled"),
    );
    deleteFolder.mockResolvedValue(undefined);
    await outlastUploadLinks(organizationId);
    await runMorningCron();

    expect(canceledIds()).toEqual([subscriptionId, subscriptionId, subscriptionId]);
    expect(deleteFolder).toHaveBeenCalledTimes(3);
    await expect(stored(organizationId)).resolves.toEqual(FINISHED);
    expect(mockReportError).toHaveBeenCalledTimes(4);
  });

  it("counts a subscription that Paddle canceled before as done", async () => {
    const { organizationId, owner, subscriptionId } = await seedDeletable();
    paddleSdk.subscriptions.cancel.mockRejectedValue(new Error("It is canceled already"));
    paddleSdk.subscriptions.get.mockResolvedValue(paddleSubscription(subscriptionId, "canceled"));

    await deleteOrganization(owner, organizationId);

    await expect(stored(organizationId)).resolves.toEqual(swept(organizationId));
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("stops trying once a webhook says that the subscription is canceled", async () => {
    const { organizationId, owner, subscriptionId } = await seedDeletable();
    paddleSdk.subscriptions.cancel.mockRejectedValue(PADDLE_DOWN);
    await deleteOrganization(owner, organizationId);
    expect(canceledIds()).toEqual([subscriptionId]);

    await deliverSubscriptionEvent(organizationId, "canceled", new Date());
    await runMorningCron();

    expect(canceledIds()).toEqual([subscriptionId]);
    await expect(stored(organizationId)).resolves.toEqual(swept(organizationId));
  });

  it("keeps the subscription canceled when an older webhook arrives after the cancellation", async () => {
    const { organizationId, owner } = await seedDeletable();
    const before = new Date(Date.now() - time.ONE_MINUTE);
    await deleteOrganization(owner, organizationId);

    await deliverSubscriptionEvent(organizationId, "active", before);
    await expect(stored(organizationId)).resolves.toEqual(swept(organizationId));

    await deliverSubscriptionEvent(organizationId, "canceled", new Date());
    await expect(stored(organizationId)).resolves.toEqual(swept(organizationId));
  });

  it("finishes the other organizations when one fails", async () => {
    const failing = await seedDeleted({ updatedAt: new Date(NOW.getTime() - time.ONE_DAY) });
    const other = await seedDeleted({
      deletedAt: new Date(NOW.getTime() - time.ONE_DAY),
      logoKey: "logos/invented",
    });
    paddleSdk.subscriptions.cancel.mockImplementation(async (id) => {
      if (id === subscriptionIdOf(failing)) {
        throw PADDLE_DOWN;
      }

      return paddleSubscription(id, "canceled");
    });

    await runMorningCron();

    expect(canceledIds()).toEqual([failing, other].map(subscriptionIdOf));
    await expect(stored(failing)).resolves.toMatchObject({ status: "active" });
    await expect(stored(other)).resolves.toEqual(FINISHED);
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ message: PADDLE_DOWN.message }),
      {
        extra: {
          phase: "organization_delete_subscription_cancel",
          organizationId: failing,
          paddleSubscriptionId: subscriptionIdOf(failing),
        },
      },
    );
  });

  it("takes a limited number a day, and lets failures wait behind those not tried yet", async () => {
    const perRun = 20;
    const failing: string[] = [];

    for (let index = 0; index < perRun; index += 1) {
      failing.push(await seedDeleted({ updatedAt: new Date(NOW.getTime() - time.ONE_DAY) }));
    }

    const newest = await seedDeleted();
    paddleSdk.subscriptions.cancel.mockRejectedValue(PADDLE_DOWN);

    await runMorningCron();
    expect(canceledIds().toSorted()).toEqual(failing.map(subscriptionIdOf).toSorted());

    paddleSdk.subscriptions.cancel.mockClear();
    await runMorningCron();
    expect(canceledIds()).toHaveLength(perRun);
    expect(canceledIds()[0]).toBe(subscriptionIdOf(newest));
  });

  it("never touches an organization that is not deleted", async () => {
    const { organizationId } = await seedPaidOrganization();
    const logoKey = `logos/${organizationId}/${randomUUID()}.png`;
    await prisma.organization.update({ where: { id: organizationId }, data: { logoKey } });

    await runMorningCron();
    await deletedOrganizationService.finish(organizationId);

    expect(paddleSdk.subscriptions.cancel).not.toHaveBeenCalled();
    expect(deleteFolder).not.toHaveBeenCalled();
    await expect(stored(organizationId)).resolves.toEqual({
      isDeleted: false,
      logoKey,
      status: "active",
    });
  });
});

describe("the web monitors of a deleted organization (integration)", () => {
  function webQuery(product: Subscriber, phrase: string): SubscribeInput {
    return { ...phraseQuery(product, phrase), source: "web", kind: "hiring" };
  }

  async function watch(product: Subscriber, phrase: string, monitorId: string) {
    const { query } = await subscribeProduct(webQuery(product, phrase), NOW);
    const service = serveMonitors(query.id);
    serveMonitor(service, monitorId);
    await repositories.signalQuery.setExternalMonitorId(query.id, monitorId);

    return { query, service };
  }

  function monitorsLeft({ left }: MonitorService): string[] {
    return [...left];
  }

  it("are deleted, while a search shared with a paying organization keeps its monitor and its results", async () => {
    const owner = await seedUser();
    const deleted = await seedSubscriber("deleted");
    const paying = await seedSubscriber("paying");
    await join(owner, deleted.organizationId, "owner");
    await join(owner, paying.organizationId, "owner");
    const own = await watch(deleted, '"head of finance"', "mon_own");
    const shared = await watch(deleted, '"head of support"', "mon_shared");
    await subscribeProduct(webQuery(paying, '"head of support"'), NOW);
    sentJobs.length = 0;

    await deleteOrganization(owner, deleted.organizationId);
    await dispatchDueQueries(NOW);

    expect(monitorsLeft(own.service)).toEqual([]);
    await expect(storedQuery(own.query)).resolves.toMatchObject({
      externalMonitorId: null,
      status: "stopped",
    });
    expect(monitorsLeft(shared.service)).toEqual(["mon_shared"]);
    await expect(storedQuery(shared.query)).resolves.toMatchObject({
      externalMonitorId: "mon_shared",
      status: "active",
    });

    const url = "https://jobs.example/support";
    serveRun({
      monitorId: "mon_shared",
      runId: "run_1",
      credits: 1,
      detectedAt: NOW,
      evidence: [{ url, after: "Lumen is hiring a head of support" }],
      results: [{ url, published_at: null }],
    });
    const res = await app.request(
      `/api/webhooks/context-dev/${shared.query.id}?token=${contextDevToken(shared.query.id)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(runCompletedEvent("run_1")),
      },
    );
    expect(res.status).toBe(httpStatus.OK);
    await deliverQueryJobs(signalSources);

    await expect(gradeJobsOf(paying)).resolves.toEqual([[url]]);
    await expect(gradeJobsOf(deleted)).resolves.toEqual([]);
    expect(mockReportError).not.toHaveBeenCalled();
  });
});
