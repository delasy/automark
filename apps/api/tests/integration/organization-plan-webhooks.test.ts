import type { OrganizationSubscription } from "@huglead/db";
import { httpStatus } from "@huglead/shared/constants";
import fc from "fast-check";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { settleBackgroundWork } from "../helpers/cloudflare-workers.js";
import { captureConsoleLines, loggedLines } from "../helpers/console-lines.js";
import { installFetchRoutes } from "../helpers/fetch-routes.js";
import {
  paddleSignature,
  paddleSubscriptionEventBody,
  paddleTransactionEventBody,
  signedPaddleDelivery,
} from "../helpers/paddle-webhook.js";
import { fakePosthogIngest } from "../helpers/posthog-ingest.js";

const PLAN_PRICE_ID = "pri_plan_webhook";
const TRIAL_PRICE_ID = "pri_plan_webhook_trial";
const OTHER_AMOUNT_PRICE_ID = "pri_plan_webhook_other_amount";
const FORMER_PRICE_ID = "pri_plan_webhook_former";
const FORMER_AMOUNT_PRICE_ID = "pri_plan_webhook_former_amount";

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: vi.fn(),
}));

const { mockGetSession } = vi.hoisted(() => ({
  mockGetSession: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("../../src/lib/auth.js", () => ({
  auth: {
    api: { getSession: async () => ({ headers: new Headers(), response: await mockGetSession() }) },
    handler: vi.fn(),
  },
}));

const { paddleSdk } = vi.hoisted(() => {
  process.env.PADDLE_ORGANIZATION_PLAN_PRODUCT_ID = "pro_plan_webhook";

  return {
    paddleSdk: {
      prices: { list: vi.fn() },
      subscriptions: { cancel: vi.fn(), get: vi.fn() },
      transactions: { list: vi.fn() },
      adjustments: { create: vi.fn() },
    },
  };
});

vi.mock("@paddle/paddle-node-sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@paddle/paddle-node-sdk")>();
  return {
    ...actual,
    Paddle: class {
      public prices = paddleSdk.prices;
      public subscriptions = paddleSdk.subscriptions;
      public transactions = paddleSdk.transactions;
      public adjustments = paddleSdk.adjustments;
      public webhooks = new actual.Webhooks();

      public constructor() {
        actual.NodeRuntime.initialize();
      }
    },
  };
});

interface CatalogPeriod {
  interval: "day" | "week" | "month" | "year";
  frequency: number;
}

interface CatalogPrice {
  id: string;
  customData: unknown;
  unitPrice: { amount: string; currencyCode: string };
  billingCycle: CatalogPeriod | null;
  trialPeriod: CatalogPeriod | null;
  quantity: { minimum: number; maximum: number };
  unitPriceOverrides: readonly unknown[];
}

const planPrice: CatalogPrice = {
  id: PLAN_PRICE_ID,
  customData: { lookup_key: "organization_month" },
  unitPrice: { amount: "9900", currencyCode: "USD" },
  billingCycle: { interval: "month", frequency: 1 },
  trialPeriod: null,
  quantity: { minimum: 1, maximum: 1 },
  unitPriceOverrides: [],
};

const catalogPrices: readonly CatalogPrice[] = [
  planPrice,
  { ...planPrice, id: TRIAL_PRICE_ID, trialPeriod: { interval: "day", frequency: 7 } },
  {
    ...planPrice,
    id: FORMER_AMOUNT_PRICE_ID,
    unitPrice: { amount: "10000", currencyCode: "USD" },
  },
  {
    ...planPrice,
    id: OTHER_AMOUNT_PRICE_ID,
    unitPrice: { amount: "12000", currencyCode: "USD" },
  },
];

function asyncIterable<T>(items: readonly T[]): AsyncIterable<T> {
  return {
    async *[Symbol.asyncIterator]() {
      for (const item of items) {
        yield item;
      }
    },
  };
}

interface FakeTransaction {
  id: string;
  status: "paid" | "completed";
  details: { totals: { grandTotal: string } };
}

function chargedTransaction(id: string, status: FakeTransaction["status"]): FakeTransaction {
  return { id, status, details: { totals: { grandTotal: "9900" } } };
}

function paddleSubscription(id: string, status: string) {
  return {
    id,
    customerId: CUSTOMER_ID,
    status,
    items: [{ quantity: 1, price: { id: PLAN_PRICE_ID } }],
    currentBillingPeriod: { startsAt: PERIOD_START, endsAt: PERIOD_END },
    scheduledChange: null,
  };
}

const { app } = await import("../../src/app.js");
const { prisma, repositories } = await import("@huglead/db");
const errorReporting = await import("../../src/lib/error-reporting.js");

const ownerEmail = `tp-owner-${randomUUID()}@example.com`;
const slugPrefix = `tp${randomUUID().slice(0, 6)}`;

const PERIOD_START = "2026-07-01T00:00:00.000000Z";
const PERIOD_END = "2026-08-01T00:00:00.000000Z";

const CUSTOMER_ID = `ctm-${randomUUID()}`;

let ownerId: string;
let organizationId: string;
let subscriptionId: string;

interface SubscriptionPayload {
  status?: string;
  priceId?: string;
  quantity?: number;
  scheduledChange?: { action: string; effectiveAt: string } | null;
  customData?: unknown;
  customerId?: string;
  paddleSubscriptionId?: string;
}

function webhookBody(eventType: string, occurredAt: string, payload: SubscriptionPayload): string {
  const customData = payload.customData ?? { kind: "organization_plan", organizationId };
  const customerId = payload.customerId ?? CUSTOMER_ID;

  if (eventType.startsWith("transaction.")) {
    return paddleTransactionEventBody({
      eventType,
      occurredAt,
      status: "completed",
      customerId,
      customData,
    });
  }

  return paddleSubscriptionEventBody({
    eventType,
    occurredAt,
    subscriptionId: payload.paddleSubscriptionId ?? subscriptionId,
    customerId,
    status: payload.status ?? "active",
    priceId: payload.priceId ?? PLAN_PRICE_ID,
    quantity: payload.quantity,
    customData,
    currentBillingPeriod: { startsAt: PERIOD_START, endsAt: PERIOD_END },
    scheduledChange: payload.scheduledChange ?? null,
  });
}

let stagedBody = "";

function stageDelivery(
  eventType: string,
  occurredAt: string,
  payload: SubscriptionPayload = {},
): void {
  stagedBody = webhookBody(eventType, occurredAt, payload);
}

async function postWebhook(): Promise<Response> {
  return app.request("/api/webhooks/paddle", signedPaddleDelivery(stagedBody));
}

async function deliver(
  eventType: string,
  occurredAt: string,
  payload: SubscriptionPayload = {},
): Promise<void> {
  stageDelivery(eventType, occurredAt, payload);

  const res = await postWebhook();

  expect(res.status).toBe(httpStatus.OK);
}

async function readSubscription(): Promise<OrganizationSubscription | null> {
  return repositories.organizationSubscription.findByOrganizationId(organizationId);
}

beforeAll(async () => {
  const owner = await prisma.user.create({
    data: {
      id: randomUUID(),
      email: ownerEmail,
      name: "Plan Owner",
      emailVerified: true,
      paddleCustomerId: CUSTOMER_ID,
    },
  });
  ownerId = owner.id;

  const organization = await prisma.organization.create({
    data: {
      name: "Plan Webhooks Organization",
      slug: `${slugPrefix}-organization`,
      members: { create: [{ userId: ownerId, role: "owner" }] },
    },
  });
  organizationId = organization.id;
});

afterAll(async () => {
  await prisma.organizationSubscription.deleteMany({ where: { organizationId } });
  await prisma.organizationMember.deleteMany({ where: { userId: ownerId } });
  await prisma.organization.deleteMany({ where: { id: organizationId } });
  await prisma.user.deleteMany({ where: { id: ownerId } });
  await prisma.$disconnect();
});

beforeEach(async () => {
  mockGetSession.mockReset();
  mockGetSession.mockResolvedValue(null);
  vi.clearAllMocks();
  paddleSdk.prices.list.mockImplementation(() => asyncIterable(catalogPrices));
  paddleSdk.subscriptions.cancel.mockImplementation((id: string) =>
    Promise.resolve({ ...paddleSubscription(id, "canceled"), currentBillingPeriod: null }),
  );
  paddleSdk.subscriptions.get.mockImplementation((id: string) =>
    Promise.resolve(paddleSubscription(id, "active")),
  );
  paddleSdk.transactions.list.mockImplementation(() => asyncIterable([]));
  paddleSdk.adjustments.create.mockResolvedValue({ id: "adj_webhook" });

  await prisma.organizationSubscription.deleteMany({ where: { organizationId } });
  subscriptionId = `sub-${randomUUID()}`;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("POST /api/webhooks/paddle subscription lifecycle (integration)", () => {
  it("sends nothing to PostHog while POSTHOG_KEY is unset", async () => {
    installFetchRoutes();
    const ingest = fakePosthogIngest();

    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", { status: "trialing" });
    await deliver("subscription.activated", "2026-07-15T00:00:00.000000Z", { status: "active" });
    await deliver("subscription.canceled", "2026-08-01T00:00:00.000000Z", { status: "canceled" });
    await settleBackgroundWork();

    expect(await readSubscription()).toMatchObject({ status: "canceled" });
    expect(ingest.captures).toEqual([]);
  });

  it("creates the organization's subscription and holds it against redelivery and reordering", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z");

    const created = await readSubscription();
    expect(created).toMatchObject({
      plan: "organization",
      billingInterval: "month",
      status: "active",
      paddleSubscriptionId: subscriptionId,
      currentPeriodStart: new Date(PERIOD_START),
      currentPeriodEnd: new Date(PERIOD_END),
      pendingCancel: false,
      pendingEffectiveAt: null,
    });

    await deliver("subscription.past_due", "2026-08-01T00:00:00.000000Z", { status: "past_due" });

    expect(await readSubscription()).toMatchObject({ status: "past_due" });

    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z");

    expect(await readSubscription()).toMatchObject({ status: "past_due" });
    expect(await prisma.organizationSubscription.count({ where: { organizationId } })).toBe(1);
  });

  it("keeps following a subscription sold before the rename, on its former price key and custom data", async () => {
    const customData = { kind: "team_plan", teamId: organizationId };
    const formerPrice = {
      ...planPrice,
      id: FORMER_PRICE_ID,
      customData: { lookup_key: "team_month" },
    };
    paddleSdk.prices.list.mockImplementation(() => asyncIterable([formerPrice]));
    const former = { customData, priceId: FORMER_PRICE_ID };

    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", former);
    expect(await readSubscription()).toMatchObject({
      plan: "organization",
      status: "active",
      paddleSubscriptionId: subscriptionId,
    });

    await deliver("subscription.updated", "2026-07-02T00:00:00.000000Z", {
      ...former,
      scheduledChange: { action: "cancel", effectiveAt: PERIOD_END },
    });
    expect(await readSubscription()).toMatchObject({ status: "active", pendingCancel: true });

    await deliver("subscription.canceled", "2026-08-01T00:00:00.000000Z", {
      ...former,
      status: "canceled",
    });
    expect(await readSubscription()).toMatchObject({ status: "canceled" });
  });

  it("activates a checkout paid at the former $100 price and follows it to its end, never calling the price unknown", async () => {
    const former = { priceId: FORMER_AMOUNT_PRICE_ID };

    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", former);
    expect(await readSubscription()).toMatchObject({
      status: "active",
      paddleSubscriptionId: subscriptionId,
    });

    await deliver("subscription.past_due", "2026-08-01T00:00:00.000000Z", {
      ...former,
      status: "past_due",
    });
    expect(await readSubscription()).toMatchObject({ status: "past_due" });

    await deliver("subscription.updated", "2026-08-02T00:00:00.000000Z", former);
    expect(await readSubscription()).toMatchObject({ status: "active" });

    await deliver("subscription.canceled", "2026-09-01T00:00:00.000000Z", {
      ...former,
      status: "canceled",
    });
    expect(await readSubscription()).toMatchObject({ status: "canceled" });

    expect(errorReporting.reportError).not.toHaveBeenCalledWith(
      new Error("Paddle subscription is on a price that does not match the plan"),
      expect.anything(),
    );
    expect(paddleSdk.subscriptions.cancel).not.toHaveBeenCalled();
  });

  it("follows a trialing subscription to active on the plan's own price, writing no trial use", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", { status: "trialing" });

    expect(await readSubscription()).toMatchObject({ status: "trialing" });

    await deliver("subscription.updated", "2026-07-08T00:00:00.000000Z", { status: "active" });

    expect(await readSubscription()).toMatchObject({ status: "active" });
    const owner = await prisma.user.findUniqueOrThrow({ where: { id: ownerId } });
    expect(owner.trialUsedAt).toBeNull();
  });

  it("persists the subscription whatever quantity Paddle reports", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", { quantity: 4 });

    expect(await readSubscription()).toMatchObject({ paddleSubscriptionId: subscriptionId });
  });

  it("mirrors a Paddle scheduled cancel and clears it when Paddle no longer has one", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z");

    await deliver("subscription.updated", "2026-07-11T00:00:00.000000Z", {
      scheduledChange: { action: "cancel", effectiveAt: PERIOD_END },
    });

    expect(await readSubscription()).toMatchObject({
      status: "active",
      pendingCancel: true,
      pendingEffectiveAt: new Date(PERIOD_END),
    });

    await deliver("subscription.updated", "2026-07-12T00:00:00.000000Z");

    expect(await readSubscription()).toMatchObject({
      pendingCancel: false,
      pendingEffectiveAt: null,
    });
  });

  it("preserves terminal cancellation idempotently", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z");
    await deliver("subscription.updated", "2026-07-14T00:00:00.000000Z", {
      scheduledChange: { action: "cancel", effectiveAt: PERIOD_END },
    });

    await deliver("subscription.canceled", "2026-08-01T00:00:00.000000Z", { status: "canceled" });

    expect(await readSubscription()).toMatchObject({
      status: "canceled",
      pendingCancel: false,
      pendingEffectiveAt: null,
    });

    await deliver("subscription.canceled", "2026-08-01T00:00:00.000000Z", { status: "canceled" });

    expect(await readSubscription()).toMatchObject({ status: "canceled" });
    expect(await prisma.organizationSubscription.count({ where: { organizationId } })).toBe(1);
  });

  it("moves the organization's canceled row onto the subscription it buys next", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z");
    await deliver("subscription.canceled", "2026-08-01T00:00:00.000000Z", { status: "canceled" });

    const resubscribed = `sub-${randomUUID()}`;
    await deliver("subscription.created", "2026-08-02T00:00:00.000000Z", {
      paddleSubscriptionId: resubscribed,
    });

    expect(await readSubscription()).toMatchObject({
      paddleSubscriptionId: resubscribed,
      status: "active",
    });
    expect(await prisma.organizationSubscription.count({ where: { organizationId } })).toBe(1);
  });

  it("only syncs the status of a recorded subscription whose price is not the plan's, reports it and answers 200", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z");

    await deliver("subscription.past_due", "2026-08-01T00:00:00.000000Z", {
      priceId: OTHER_AMOUNT_PRICE_ID,
      status: "past_due",
    });

    expect(await readSubscription()).toMatchObject({ status: "past_due" });
    expect(errorReporting.reportError).toHaveBeenCalledWith(
      new Error("Paddle subscription is on a price that does not match the plan"),
      expect.objectContaining({
        extra: expect.objectContaining({ priceId: OTHER_AMOUNT_PRICE_ID, organizationId }),
      }),
    );
    expect(paddleSdk.subscriptions.cancel).not.toHaveBeenCalled();
  });

  it.each([
    { price: "a price in no catalog", priceId: "pri_not_configured" },
    { price: "a price with a trial", priceId: TRIAL_PRICE_ID },
    { price: "a price of another amount", priceId: OTHER_AMOUNT_PRICE_ID },
  ])(
    "fails and reports the delivery of a subscription on $price, and neither records, cancels nor refunds it",
    async ({ priceId }) => {
      stageDelivery("subscription.created", "2026-07-01T00:00:00.000000Z", { priceId });

      const res = await postWebhook();

      expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
      expect(errorReporting.reportError).toHaveBeenCalledWith(
        new Error("Paddle subscription is on a price that does not match the plan"),
        expect.objectContaining({ extra: expect.objectContaining({ priceId, organizationId }) }),
      );
      expect(await readSubscription()).toBeNull();
      expect(paddleSdk.subscriptions.cancel).not.toHaveBeenCalled();
      expect(paddleSdk.adjustments.create).not.toHaveBeenCalled();
    },
  );

  it("answers non-2xx so Paddle redelivers when the price catalog cannot be read", async () => {
    paddleSdk.prices.list.mockImplementation(() => {
      throw new Error("paddle down");
    });

    stageDelivery("subscription.created", "2026-07-01T00:00:00.000000Z", {
      priceId: "pri_not_configured",
    });

    const res = await postWebhook();

    expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    expect(await readSubscription()).toBeNull();
  });

  it("ignores a subscription that is not an organization plan", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {
      customData: { kind: "something_else", organizationId },
    });

    expect(await readSubscription()).toBeNull();
  });

  it("cancels and refunds a subscription whose payer does not own the organization its custom data names", async () => {
    const transactionId = `txn-${randomUUID()}`;
    paddleSdk.transactions.list.mockImplementation(() =>
      asyncIterable([chargedTransaction(transactionId, "completed")]),
    );

    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {
      customerId: `ctm-${randomUUID()}`,
    });

    expect(await readSubscription()).toBeNull();
    expect(paddleSdk.subscriptions.cancel).toHaveBeenCalledExactlyOnceWith(subscriptionId, {
      effectiveFrom: "immediately",
    });
    expect(paddleSdk.adjustments.create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ action: "refund", type: "full", transactionId }),
    );
  });
});

describe("POST /api/webhooks/paddle stray subscriptions (integration)", () => {
  async function subscribeOrganization(): Promise<void> {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {});
  }

  it("cancels a second checkout for an organization that already has a live subscription and refunds its payment", async () => {
    await subscribeOrganization();
    const stray = `sub-${randomUUID()}`;
    const transactionId = `txn-${randomUUID()}`;
    paddleSdk.transactions.list.mockImplementation(() =>
      asyncIterable([chargedTransaction(transactionId, "completed")]),
    );

    await deliver("subscription.created", "2026-07-01T00:05:00.000000Z", {
      paddleSubscriptionId: stray,
    });

    expect(await readSubscription()).toMatchObject({ paddleSubscriptionId: subscriptionId });
    expect(paddleSdk.subscriptions.cancel).toHaveBeenCalledExactlyOnceWith(stray, {
      effectiveFrom: "immediately",
    });
    expect(paddleSdk.transactions.list).toHaveBeenCalledWith({
      subscriptionId: [stray],
      status: ["paid", "completed"],
    });
    expect(paddleSdk.adjustments.create).toHaveBeenCalledExactlyOnceWith({
      action: "refund",
      type: "full",
      transactionId,
      reason: "Duplicate subscription for an organization that already had one or none",
    });
  });

  it("neither cancels nor refunds a stray twice when its delivery comes again", async () => {
    await subscribeOrganization();
    const stray = `sub-${randomUUID()}`;
    const transactionId = `txn-${randomUUID()}`;
    paddleSdk.transactions.list.mockImplementation(() =>
      asyncIterable([chargedTransaction(transactionId, "completed")]),
    );
    stageDelivery("subscription.created", "2026-07-01T00:05:00.000000Z", {
      paddleSubscriptionId: stray,
    });

    expect((await postWebhook()).status).toBe(httpStatus.OK);
    expect((await postWebhook()).status).toBe(httpStatus.OK);

    expect(paddleSdk.subscriptions.cancel).toHaveBeenCalledOnce();
    expect(paddleSdk.adjustments.create).toHaveBeenCalledOnce();
  });

  it("cancels a stray on the redelivery that follows a cancel Paddle refused", async () => {
    await subscribeOrganization();
    const stray = `sub-${randomUUID()}`;
    const transactionId = `txn-${randomUUID()}`;
    paddleSdk.subscriptions.cancel.mockRejectedValueOnce(new Error("paddle down"));
    paddleSdk.transactions.list.mockImplementation(() =>
      asyncIterable([chargedTransaction(transactionId, "completed")]),
    );
    stageDelivery("subscription.created", "2026-07-01T00:05:00.000000Z", {
      paddleSubscriptionId: stray,
    });

    expect((await postWebhook()).status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    expect(paddleSdk.adjustments.create).not.toHaveBeenCalled();

    expect((await postWebhook()).status).toBe(httpStatus.OK);
    expect(paddleSdk.subscriptions.cancel).toHaveBeenCalledTimes(2);
    expect(paddleSdk.adjustments.create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ transactionId }),
    );
  });

  it("refunds a stray's payment on the redelivery that follows a refund Paddle refused, and only once", async () => {
    await subscribeOrganization();
    const stray = `sub-${randomUUID()}`;
    const transactionId = `txn-${randomUUID()}`;
    paddleSdk.transactions.list.mockImplementation(() =>
      asyncIterable([chargedTransaction(transactionId, "completed")]),
    );
    paddleSdk.adjustments.create.mockRejectedValueOnce(new Error("refund refused"));
    stageDelivery("subscription.created", "2026-07-01T00:05:00.000000Z", {
      paddleSubscriptionId: stray,
    });

    expect((await postWebhook()).status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    expect((await postWebhook()).status).toBe(httpStatus.OK);
    expect((await postWebhook()).status).toBe(httpStatus.OK);

    expect(paddleSdk.subscriptions.cancel).toHaveBeenCalledOnce();
    expect(paddleSdk.adjustments.create).toHaveBeenCalledTimes(2);
  });

  it("cancels a stray trialing subscription, which has charged nothing to refund", async () => {
    await subscribeOrganization();
    const stray = `sub-${randomUUID()}`;
    paddleSdk.subscriptions.get.mockImplementation((id: string) =>
      Promise.resolve(paddleSubscription(id, "trialing")),
    );

    await deliver("subscription.created", "2026-07-01T00:05:00.000000Z", {
      paddleSubscriptionId: stray,
      status: "trialing",
    });

    expect(paddleSdk.subscriptions.cancel).toHaveBeenCalledExactlyOnceWith(stray, {
      effectiveFrom: "immediately",
    });
    expect(paddleSdk.transactions.list).not.toHaveBeenCalled();
    expect(paddleSdk.adjustments.create).not.toHaveBeenCalled();
  });

  it("fails a stray's delivery while its payment is still settling, and refunds it on the redelivery", async () => {
    await subscribeOrganization();
    const stray = `sub-${randomUUID()}`;
    const transactionId = `txn-${randomUUID()}`;
    paddleSdk.transactions.list.mockImplementation(() =>
      asyncIterable([chargedTransaction(transactionId, "paid")]),
    );
    stageDelivery("subscription.created", "2026-07-01T00:05:00.000000Z", {
      paddleSubscriptionId: stray,
    });

    const settling = await postWebhook();

    expect(settling.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    expect(paddleSdk.subscriptions.cancel).toHaveBeenCalledExactlyOnceWith(stray, {
      effectiveFrom: "immediately",
    });
    expect(paddleSdk.adjustments.create).not.toHaveBeenCalled();

    paddleSdk.transactions.list.mockImplementation(() =>
      asyncIterable([chargedTransaction(transactionId, "completed")]),
    );
    const redelivered = await postWebhook();

    expect(redelivered.status).toBe(httpStatus.OK);
    expect(paddleSdk.subscriptions.cancel).toHaveBeenCalledOnce();
    expect(paddleSdk.adjustments.create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ transactionId }),
    );
  });

  it("cancels a checkout for an organization that was deleted", async () => {
    const deleted = await prisma.organization.create({
      data: {
        name: "Deleted Plan Organization",
        slug: `${slugPrefix}-deleted`,
        deletedAt: new Date("2026-06-30T00:00:00.000Z"),
        members: { create: [{ userId: ownerId, role: "owner" }] },
      },
    });

    try {
      await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {
        customData: { kind: "organization_plan", organizationId: deleted.id },
      });

      expect(paddleSdk.subscriptions.cancel).toHaveBeenCalledExactlyOnceWith(subscriptionId, {
        effectiveFrom: "immediately",
      });
      expect(
        await prisma.organizationSubscription.count({ where: { organizationId: deleted.id } }),
      ).toBe(0);
    } finally {
      await prisma.organizationMember.deleteMany({ where: { organizationId: deleted.id } });
      await prisma.organization.delete({ where: { id: deleted.id } });
    }
  });
});

describe("POST /api/webhooks/paddle transaction events (integration)", () => {
  it.each(["transaction.completed", "transaction.paid", "transaction.created"])(
    "acknowledges %s for a legacy top-up with 200 and changes no organization data",
    async (eventType) => {
      const before = await prisma.organization.findUnique({ where: { id: organizationId } });

      await deliver(eventType, "2026-07-01T00:00:00.000000Z", {
        customData: { kind: "credit_topup", organizationId, creditMicroAmount: "5000000" },
      });

      expect(await prisma.organization.findUnique({ where: { id: organizationId } })).toEqual(
        before,
      );
      expect(await readSubscription()).toBeNull();
    },
  );
});

describe("POST /api/webhooks/paddle signature verification (integration)", () => {
  const SIGNATURE_TOLERANCE_SECONDS = 5;

  function createdBody(): string {
    return webhookBody("subscription.created", "2026-07-01T00:00:00.000000Z", {});
  }

  async function postSigned(body: string, signature: string | null): Promise<Response> {
    const headers = new Headers({ "content-type": "application/json" });

    if (signature !== null) {
      headers.set("paddle-signature", signature);
    }

    return app.request("/api/webhooks/paddle", { method: "POST", body, headers });
  }

  async function expectRejected(res: Response): Promise<void> {
    expect(res.status).toBe(httpStatus.UNAUTHORIZED);
    expect(await res.json()).toEqual({ success: false });
    expect(await readSubscription()).toBeNull();
  }

  it("persists the subscription from a delivery signed with the destination's secret", async () => {
    const body = createdBody();

    const res = await postSigned(body, paddleSignature(body));

    expect(res.status).toBe(httpStatus.OK);
    expect(await readSubscription()).toMatchObject({
      paddleSubscriptionId: subscriptionId,
      status: "active",
    });
  });

  it("rejects a delivery signed with another secret", async () => {
    const body = createdBody();

    await expectRejected(
      await postSigned(body, paddleSignature(body, { secret: "pdl_ntfset_another_destination" })),
    );
  });

  it("rejects a body changed after it was signed", async () => {
    const signed = createdBody();
    const tampered = signed.replace(PLAN_PRICE_ID, OTHER_AMOUNT_PRICE_ID);

    expect(tampered).not.toBe(signed);
    await expectRejected(await postSigned(tampered, paddleSignature(signed)));
  });

  it("rejects a delivery whose signature is older than Paddle's replay tolerance", async () => {
    const body = createdBody();
    const stale = Math.floor(Date.now() / 1000) - SIGNATURE_TOLERANCE_SECONDS - 60;

    await expectRejected(await postSigned(body, paddleSignature(body, { timestamp: stale })));
  });

  it("rejects a signature that carries no timestamp", async () => {
    const body = createdBody();
    const [, h1 = ""] = paddleSignature(body).split(";");

    expect(h1).toMatch(/^h1=[0-9a-f]{64}$/);
    await expectRejected(await postSigned(body, h1));
  });

  it("rejects a delivery with no Paddle-Signature header", async () => {
    await expectRejected(await postSigned(createdBody(), null));
  });

  it("logs a verified delivery's event id and type on its request line", async () => {
    const body = createdBody();
    const { event_id: eventId } = z.object({ event_id: z.string() }).parse(JSON.parse(body));
    let res = new Response();

    const lines = await captureConsoleLines(async () => {
      res = await postSigned(body, paddleSignature(body));
    });

    expect(res.status).toBe(httpStatus.OK);
    expect(loggedLines(lines, "request")).toEqual([
      expect.objectContaining({
        requestId: res.headers.get("X-Request-Id"),
        path: "/api/webhooks/paddle",
        status: httpStatus.OK,
        paddleEventId: eventId,
        paddleEventType: "subscription.created",
      }),
    ]);
  });

  it("logs a delivery with a bad signature as 401 with neither event field", async () => {
    const body = createdBody();
    let res = new Response();

    const lines = await captureConsoleLines(async () => {
      res = await postSigned(body, paddleSignature(body, { secret: "pdl_ntfset_another" }));
    });

    expect(res.status).toBe(httpStatus.UNAUTHORIZED);
    const [line, ...rest] = loggedLines(lines, "request");
    expect(rest).toEqual([]);
    expect(line).toMatchObject({ path: "/api/webhooks/paddle", status: httpStatus.UNAUTHORIZED });
    expect(line).not.toHaveProperty("paddleEventId");
    expect(line).not.toHaveProperty("paddleEventType");
  });

  it("rejects any one-character change to a signed body", async () => {
    const signed = createdBody();
    const signature = paddleSignature(signed);

    await fc.assert(
      fc.asyncProperty(
        fc.nat({ max: signed.length - 1 }),
        fc.string({ minLength: 1, maxLength: 1 }),
        async (index, replacement) => {
          fc.pre(replacement !== signed[index]);
          const tampered = `${signed.slice(0, index)}${replacement}${signed.slice(index + 1)}`;

          await expectRejected(await postSigned(tampered, signature));
        },
      ),
      { numRuns: 25 },
    );
  });
});
