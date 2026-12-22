import type { TeamSubscription } from "@automark/db";
import { httpStatus } from "@automark/shared/constants";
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

const TEAM_PRICE_ID = "pri_plan_webhook_team";
const TEAM_TRIAL_PRICE_ID = "pri_plan_webhook_team_trial";
const BUSINESS_PRICE_ID = "pri_plan_webhook_business";
const BUSINESS_TRIAL_PRICE_ID = "pri_plan_webhook_business_trial";
const LEGACY_STARTER_PRICE_ID = "pri_plan_webhook_starter";
const TEAM_YEAR_PRICE_ID = "pri_plan_webhook_team_year";
const TEAM_YEAR_TRIAL_PRICE_ID = "pri_plan_webhook_team_year_trial";
const PLAN_PRODUCT_ID = "pro_plan_webhook";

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
  process.env.PADDLE_TEAM_PLAN_PRODUCT_ID = "pro_plan_webhook";

  return {
    paddleSdk: {
      prices: { list: vi.fn() },
      subscriptions: { activate: vi.fn(), cancel: vi.fn(), get: vi.fn() },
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
  trialPeriod: (CatalogPeriod & { requiresPaymentMethod: boolean }) | null;
  quantity: { minimum: number; maximum: number };
}

function monthlyPrice(id: string, lookupKey: string, amount: string): CatalogPrice {
  return {
    id,
    customData: { lookup_key: lookupKey },
    unitPrice: { amount, currencyCode: "USD" },
    billingCycle: { interval: "month", frequency: 1 },
    trialPeriod: null,
    quantity: { minimum: 1, maximum: 1 },
  };
}

function trialPrice(id: string, lookupKey: string, amount: string): CatalogPrice {
  return {
    ...monthlyPrice(id, lookupKey, amount),
    trialPeriod: { interval: "day", frequency: 7, requiresPaymentMethod: true },
  };
}

function catalogPrices(): CatalogPrice[] {
  return [
    monthlyPrice(TEAM_PRICE_ID, "team_month", "9900"),
    trialPrice(TEAM_TRIAL_PRICE_ID, "team_month_trial", "9900"),
    monthlyPrice(BUSINESS_PRICE_ID, "business_month", "24900"),
    trialPrice(BUSINESS_TRIAL_PRICE_ID, "business_month_trial", "24900"),
    {
      ...monthlyPrice(TEAM_YEAR_PRICE_ID, "team_year", "99000"),
      billingCycle: { interval: "year", frequency: 1 },
    },
    {
      ...trialPrice(TEAM_YEAR_TRIAL_PRICE_ID, "team_year_trial", "99000"),
      billingCycle: { interval: "year", frequency: 1 },
    },
    {
      ...trialPrice(LEGACY_STARTER_PRICE_ID, "starter_monthly", "9900"),
      trialPeriod: { interval: "day", frequency: 14, requiresPaymentMethod: true },
      quantity: { minimum: 1, maximum: 100 },
    },
  ];
}

function listPrices(prices: CatalogPrice[] = catalogPrices()): AsyncIterable<CatalogPrice> {
  return asyncIterable(prices);
}

function asyncIterable<T>(items: T[]): AsyncIterable<T> {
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
    items: [{ quantity: 1, price: { id: TEAM_TRIAL_PRICE_ID } }],
    currentBillingPeriod: { startsAt: PERIOD_START, endsAt: PERIOD_END },
    scheduledChange: null,
  };
}

const priceQueries: unknown[] = [];

const { app } = await import("../../src/app.js");
const { prisma, repositories } = await import("@automark/db");
const errorReporting = await import("../../src/lib/error-reporting.js");

const ownerEmail = `tp-owner-${randomUUID()}@example.com`;
const slugPrefix = `tp${randomUUID().slice(0, 6)}`;

const PERIOD_START = "2026-07-01T00:00:00.000000Z";
const PERIOD_END = "2026-08-01T00:00:00.000000Z";

const CUSTOMER_ID = `ctm-${randomUUID()}`;

let ownerId: string;
let teamId: string;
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
  const customData = payload.customData ?? { kind: "team_plan", teamId };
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
    priceId: payload.priceId ?? TEAM_TRIAL_PRICE_ID,
    quantity: payload.quantity,
    customData,
    currentBillingPeriod: { startsAt: PERIOD_START, endsAt: PERIOD_END },
    scheduledChange: payload.scheduledChange ?? null,
  });
}

let stagedBody = "";
const stagedOnce: string[] = [];

function stageDelivery(
  eventType: string,
  occurredAt: string,
  payload: SubscriptionPayload = {},
): void {
  stagedBody = webhookBody(eventType, occurredAt, payload);
}

function stageDeliveryOnce(
  eventType: string,
  occurredAt: string,
  payload: SubscriptionPayload,
): void {
  stagedOnce.push(webhookBody(eventType, occurredAt, payload));
}

async function postWebhook(): Promise<Response> {
  return app.request(
    "/api/webhooks/paddle",
    signedPaddleDelivery(stagedOnce.shift() ?? stagedBody),
  );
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

async function readSubscription(): Promise<TeamSubscription | null> {
  return repositories.teamSubscription.findByTeamId(teamId);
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

  const team = await prisma.team.create({
    data: {
      name: "Plan Webhooks Team",
      slug: `${slugPrefix}-team`,
      members: { create: [{ userId: ownerId, role: "owner" }] },
    },
  });
  teamId = team.id;
});

afterAll(async () => {
  await prisma.teamSubscription.deleteMany({ where: { teamId } });
  await prisma.teamMember.deleteMany({ where: { userId: ownerId } });
  await prisma.team.deleteMany({ where: { id: teamId } });
  await prisma.user.deleteMany({ where: { id: ownerId } });
  await prisma.$disconnect();
});

beforeEach(async () => {
  mockGetSession.mockReset();
  mockGetSession.mockResolvedValue(null);
  vi.clearAllMocks();
  paddleSdk.prices.list.mockImplementation((query: unknown) => {
    priceQueries.push(query);
    return listPrices();
  });
  paddleSdk.subscriptions.activate.mockImplementation((id: string) =>
    Promise.resolve(paddleSubscription(id, "active")),
  );
  paddleSdk.subscriptions.cancel.mockImplementation((id: string) =>
    Promise.resolve({ ...paddleSubscription(id, "canceled"), currentBillingPeriod: null }),
  );
  paddleSdk.subscriptions.get.mockImplementation((id: string) =>
    Promise.resolve(paddleSubscription(id, "active")),
  );
  paddleSdk.transactions.list.mockImplementation(() => asyncIterable([]));
  paddleSdk.adjustments.create.mockResolvedValue({ id: "adj_webhook" });

  await prisma.teamSubscription.deleteMany({ where: { teamId } });
  await prisma.user.update({ where: { id: ownerId }, data: { trialUsedAt: null } });
  subscriptionId = `sub-${randomUUID()}`;
  stagedOnce.length = 0;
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

  it("creates the team's subscription and holds it against redelivery and reordering", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z");

    const created = await readSubscription();
    expect(created).toMatchObject({
      plan: "team",
      status: "active",
      paddleSubscriptionId: subscriptionId,
      currentPeriodStart: new Date(PERIOD_START),
      currentPeriodEnd: new Date(PERIOD_END),
      pendingCancel: false,
      pendingEffectiveAt: null,
    });

    await deliver("subscription.updated", "2026-07-10T00:00:00.000000Z", {
      priceId: BUSINESS_PRICE_ID,
      status: "past_due",
    });

    expect(await readSubscription()).toMatchObject({
      plan: "business",
      status: "past_due",
    });

    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z");

    expect(await readSubscription()).toMatchObject({
      plan: "business",
      status: "past_due",
    });
    expect(await prisma.teamSubscription.count({ where: { teamId } })).toBe(1);
  });

  it("maps the trial and the standard price of a plan to the same plan", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {
      priceId: BUSINESS_TRIAL_PRICE_ID,
      status: "trialing",
    });

    expect(await readSubscription()).toMatchObject({ plan: "business", status: "trialing" });

    await deliver("subscription.updated", "2026-07-08T00:00:00.000000Z", {
      priceId: BUSINESS_PRICE_ID,
      status: "active",
    });

    expect(await readSubscription()).toMatchObject({ plan: "business", status: "active" });
  });

  it("records the billing cycle the price sells and follows a switch to annual", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {
      priceId: TEAM_PRICE_ID,
    });

    expect(await readSubscription()).toMatchObject({ plan: "team", billingInterval: "month" });

    await deliver("subscription.updated", "2026-07-10T00:00:00.000000Z", {
      priceId: TEAM_YEAR_PRICE_ID,
    });

    expect(await readSubscription()).toMatchObject({ plan: "team", billingInterval: "year" });
  });

  it("maps the annual trial price to its plan billed yearly", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {
      priceId: TEAM_YEAR_TRIAL_PRICE_ID,
      status: "trialing",
    });

    expect(await readSubscription()).toMatchObject({
      plan: "team",
      billingInterval: "year",
      status: "trialing",
    });
  });

  it("leaves an app-side scheduled switch to monthly billing alone", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {
      priceId: TEAM_YEAR_PRICE_ID,
    });
    const effectiveAt = new Date(PERIOD_END);
    await prisma.teamSubscription.update({
      where: { teamId },
      data: { pendingBillingInterval: "month", pendingEffectiveAt: effectiveAt },
    });

    await deliver("subscription.updated", "2026-07-13T00:00:00.000000Z", {
      priceId: TEAM_YEAR_PRICE_ID,
    });

    expect(await readSubscription()).toMatchObject({
      billingInterval: "year",
      pendingBillingInterval: "month",
      pendingPlan: null,
      pendingEffectiveAt: effectiveAt,
    });
  });

  it("clears a scheduled switch to monthly billing when the subscription is canceled", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {
      priceId: TEAM_YEAR_PRICE_ID,
    });
    await prisma.teamSubscription.update({
      where: { teamId },
      data: { pendingBillingInterval: "month", pendingEffectiveAt: new Date(PERIOD_END) },
    });

    await deliver("subscription.canceled", "2026-07-14T00:00:00.000000Z", {
      priceId: TEAM_YEAR_PRICE_ID,
      status: "canceled",
    });

    expect(await readSubscription()).toMatchObject({
      status: "canceled",
      pendingBillingInterval: null,
      pendingEffectiveAt: null,
    });
  });

  it("uses up the owner's one trial, dated at the trial's start, when the first subscription arrives trialing", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:05.000000Z", { status: "trialing" });

    const owner = await prisma.user.findUniqueOrThrow({ where: { id: ownerId } });
    expect(owner.trialUsedAt).toEqual(new Date(PERIOD_START));
    expect(paddleSdk.subscriptions.activate).not.toHaveBeenCalled();
  });

  it("keeps the date of the owner's first trial when a later subscription trials again", async () => {
    const firstTrial = new Date("2026-05-01T00:00:00.000Z");
    await prisma.user.update({ where: { id: ownerId }, data: { trialUsedAt: firstTrial } });

    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", { status: "trialing" });

    const owner = await prisma.user.findUniqueOrThrow({ where: { id: ownerId } });
    expect(owner.trialUsedAt).toEqual(firstTrial);
  });

  it("ends a trial in Paddle, billing it now, when the owner's one trial went to an earlier subscription", async () => {
    await prisma.user.update({
      where: { id: ownerId },
      data: { trialUsedAt: new Date("2026-05-01T00:00:00.000Z") },
    });

    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", { status: "trialing" });

    expect(paddleSdk.subscriptions.activate).toHaveBeenCalledExactlyOnceWith(subscriptionId);
    expect(errorReporting.reportError).toHaveBeenCalledWith(
      new Error("Paddle subscription trials for an owner who already used their trial"),
      expect.objectContaining({
        extra: expect.objectContaining({ paddleSubscriptionId: subscriptionId, teamId }),
      }),
    );
    expect(await readSubscription()).toMatchObject({ status: "trialing" });
  });

  it("cancels a repeat trial at once when Paddle cannot bill it now", async () => {
    await prisma.user.update({
      where: { id: ownerId },
      data: { trialUsedAt: new Date("2026-05-01T00:00:00.000Z") },
    });
    paddleSdk.subscriptions.activate.mockRejectedValueOnce(
      new Error("subscription_payment_declined"),
    );

    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", { status: "trialing" });

    expect(paddleSdk.subscriptions.cancel).toHaveBeenCalledExactlyOnceWith(subscriptionId, {
      effectiveFrom: "immediately",
    });
  });

  it("fails a repeat trial's delivery while Paddle can neither bill nor cancel it, and ends the trial on the redelivery", async () => {
    await prisma.user.update({
      where: { id: ownerId },
      data: { trialUsedAt: new Date("2026-05-01T00:00:00.000Z") },
    });
    paddleSdk.subscriptions.activate.mockRejectedValueOnce(new Error("paddle down"));
    paddleSdk.subscriptions.cancel.mockRejectedValueOnce(new Error("paddle down"));
    stageDelivery("subscription.created", "2026-07-01T00:00:00.000000Z", { status: "trialing" });

    const failed = await postWebhook();

    expect(failed.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    expect(await readSubscription()).toMatchObject({ status: "trialing" });

    const redelivered = await postWebhook();

    expect(redelivered.status).toBe(httpStatus.OK);
    expect(paddleSdk.subscriptions.activate).toHaveBeenCalledTimes(2);
    expect(paddleSdk.subscriptions.activate).toHaveBeenLastCalledWith(subscriptionId);
  });

  it("leaves a trial running when its owner's trial date is that trial's own start", async () => {
    await prisma.user.update({
      where: { id: ownerId },
      data: { trialUsedAt: new Date(PERIOD_START) },
    });

    await deliver("subscription.trialing", "2026-07-01T00:00:01.000000Z", { status: "trialing" });

    expect(paddleSdk.subscriptions.activate).not.toHaveBeenCalled();
    expect(await readSubscription()).toMatchObject({ status: "trialing" });
  });

  it("leaves the owner's first trial running when its created and trialing events land side by side", async () => {
    stageDeliveryOnce("subscription.created", "2026-07-01T00:00:00.000000Z", {
      status: "trialing",
    });
    stageDeliveryOnce("subscription.trialing", "2026-07-01T00:00:01.000000Z", {
      status: "trialing",
    });

    const responses = await Promise.all([postWebhook(), postWebhook()]);

    expect(responses.map((res) => res.status)).toEqual([200, 200]);
    expect(paddleSdk.subscriptions.activate).not.toHaveBeenCalled();
    const owner = await prisma.user.findUniqueOrThrow({ where: { id: ownerId } });
    expect(owner.trialUsedAt).toEqual(new Date(PERIOD_START));
  });

  it.each([
    { change: "a plan change", payload: { priceId: BUSINESS_TRIAL_PRICE_ID } },
    {
      change: "a scheduled cancel",
      payload: { scheduledChange: { action: "cancel", effectiveAt: PERIOD_END } },
    },
  ])(
    "keeps a trial running through $change once its owner's trial use was backfilled after it began",
    async ({ payload }) => {
      await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", { status: "trialing" });
      const backfilledAt = new Date("2026-07-20T12:00:00.000Z");
      await prisma.user.update({ where: { id: ownerId }, data: { trialUsedAt: backfilledAt } });

      await deliver("subscription.updated", "2026-07-21T00:00:00.000000Z", {
        status: "trialing",
        ...payload,
      });

      expect(paddleSdk.subscriptions.activate).not.toHaveBeenCalled();
      expect(paddleSdk.subscriptions.cancel).not.toHaveBeenCalled();
      expect(await readSubscription()).toMatchObject({ status: "trialing" });
      const owner = await prisma.user.findUniqueOrThrow({ where: { id: ownerId } });
      expect(owner.trialUsedAt).toEqual(backfilledAt);
    },
  );

  it("ends a recorded trial on its next update when its owner's trial went to an earlier one", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", { status: "trialing" });
    await prisma.user.update({
      where: { id: ownerId },
      data: { trialUsedAt: new Date("2026-05-01T00:00:00.000Z") },
    });

    await deliver("subscription.updated", "2026-07-21T00:00:00.000000Z", {
      status: "trialing",
      priceId: BUSINESS_TRIAL_PRICE_ID,
    });

    expect(paddleSdk.subscriptions.activate).toHaveBeenCalledExactlyOnceWith(subscriptionId);
  });

  it("leaves the owner's trial unused when the first subscription arrives active", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {
      priceId: TEAM_PRICE_ID,
    });

    const owner = await prisma.user.findUniqueOrThrow({ where: { id: ownerId } });
    expect(owner.trialUsedAt).toBeNull();
  });

  it("persists the subscription whatever quantity Paddle reports", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", { quantity: 4 });

    expect(await readSubscription()).toMatchObject({
      plan: "team",
      paddleSubscriptionId: subscriptionId,
    });
  });

  it("fails the delivery of a subscription on a legacy per-seat price, so Paddle retries it, and persists nothing", async () => {
    stageDelivery("subscription.created", "2026-07-01T00:00:00.000000Z", {
      priceId: LEGACY_STARTER_PRICE_ID,
    });

    const res = await postWebhook();

    expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    expect(await readSubscription()).toBeNull();
    expect(paddleSdk.subscriptions.cancel).not.toHaveBeenCalled();
    expect(paddleSdk.adjustments.create).not.toHaveBeenCalled();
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

  it("leaves an app-side pending downgrade alone, since Paddle cannot schedule one", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {
      priceId: BUSINESS_PRICE_ID,
    });

    const effectiveAt = new Date(PERIOD_END);
    await prisma.teamSubscription.update({
      where: { teamId },
      data: { pendingPlan: "team", pendingEffectiveAt: effectiveAt },
    });

    await deliver("subscription.updated", "2026-07-13T00:00:00.000000Z", {
      priceId: BUSINESS_PRICE_ID,
    });

    expect(await readSubscription()).toMatchObject({
      pendingPlan: "team",
      pendingCancel: false,
      pendingEffectiveAt: effectiveAt,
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
      pendingPlan: null,
      pendingEffectiveAt: null,
    });

    await deliver("subscription.canceled", "2026-08-01T00:00:00.000000Z", { status: "canceled" });

    expect(await readSubscription()).toMatchObject({ status: "canceled" });
    expect(await prisma.teamSubscription.count({ where: { teamId } })).toBe(1);
  });

  it("moves the team's canceled row onto the subscription it buys next", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z");
    await deliver("subscription.canceled", "2026-08-01T00:00:00.000000Z", { status: "canceled" });

    const resubscribed = `sub-${randomUUID()}`;
    await deliver("subscription.created", "2026-08-02T00:00:00.000000Z", {
      paddleSubscriptionId: resubscribed,
      priceId: BUSINESS_PRICE_ID,
    });

    expect(await readSubscription()).toMatchObject({
      paddleSubscriptionId: resubscribed,
      plan: "business",
      status: "active",
    });
    expect(await prisma.teamSubscription.count({ where: { teamId } })).toBe(1);
  });

  it("resolves the plan from the configured product's prices, not from configuration", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {
      priceId: BUSINESS_PRICE_ID,
    });

    expect(await readSubscription()).toMatchObject({ plan: "business" });
    expect(priceQueries).toContainEqual({
      productId: [PLAN_PRODUCT_ID],
      status: ["active"],
      recurring: true,
    });
  });

  it("fails the delivery of a subscription whose price belongs to no configured plan, and neither cancels nor refunds it", async () => {
    stageDelivery("subscription.created", "2026-07-01T00:00:00.000000Z", {
      priceId: "pri_not_configured",
    });

    const res = await postWebhook();

    expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    expect(await readSubscription()).toBeNull();
    expect(paddleSdk.subscriptions.cancel).not.toHaveBeenCalled();
    expect(paddleSdk.adjustments.create).not.toHaveBeenCalled();
  });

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

  it("ignores a subscription that is not a team plan", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {
      customData: { kind: "something_else", teamId },
    });

    expect(await readSubscription()).toBeNull();
  });

  it("cancels and refunds a subscription whose payer does not own the team its custom data names", async () => {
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
  async function subscribeTeam(): Promise<void> {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {
      priceId: TEAM_PRICE_ID,
    });
  }

  it("cancels a second checkout for a team that already has a live subscription and refunds its payment", async () => {
    await subscribeTeam();
    const stray = `sub-${randomUUID()}`;
    const transactionId = `txn-${randomUUID()}`;
    paddleSdk.transactions.list.mockImplementation(() =>
      asyncIterable([chargedTransaction(transactionId, "completed")]),
    );

    await deliver("subscription.created", "2026-07-01T00:05:00.000000Z", {
      paddleSubscriptionId: stray,
      priceId: BUSINESS_PRICE_ID,
    });

    expect(await readSubscription()).toMatchObject({
      paddleSubscriptionId: subscriptionId,
      plan: "team",
    });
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
      reason: "Duplicate subscription for a team that already had one or none",
    });
  });

  it("neither cancels nor refunds a stray twice when its delivery comes again", async () => {
    await subscribeTeam();
    const stray = `sub-${randomUUID()}`;
    const transactionId = `txn-${randomUUID()}`;
    paddleSdk.transactions.list.mockImplementation(() =>
      asyncIterable([chargedTransaction(transactionId, "completed")]),
    );
    stageDelivery("subscription.created", "2026-07-01T00:05:00.000000Z", {
      paddleSubscriptionId: stray,
      priceId: BUSINESS_PRICE_ID,
    });

    expect((await postWebhook()).status).toBe(httpStatus.OK);
    expect((await postWebhook()).status).toBe(httpStatus.OK);

    expect(paddleSdk.subscriptions.cancel).toHaveBeenCalledOnce();
    expect(paddleSdk.adjustments.create).toHaveBeenCalledOnce();
  });

  it("cancels a stray on the redelivery that follows a cancel Paddle refused", async () => {
    await subscribeTeam();
    const stray = `sub-${randomUUID()}`;
    const transactionId = `txn-${randomUUID()}`;
    paddleSdk.subscriptions.cancel.mockRejectedValueOnce(new Error("paddle down"));
    paddleSdk.transactions.list.mockImplementation(() =>
      asyncIterable([chargedTransaction(transactionId, "completed")]),
    );
    stageDelivery("subscription.created", "2026-07-01T00:05:00.000000Z", {
      paddleSubscriptionId: stray,
      priceId: BUSINESS_PRICE_ID,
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
    await subscribeTeam();
    const stray = `sub-${randomUUID()}`;
    const transactionId = `txn-${randomUUID()}`;
    paddleSdk.transactions.list.mockImplementation(() =>
      asyncIterable([chargedTransaction(transactionId, "completed")]),
    );
    paddleSdk.adjustments.create.mockRejectedValueOnce(new Error("refund refused"));
    stageDelivery("subscription.created", "2026-07-01T00:05:00.000000Z", {
      paddleSubscriptionId: stray,
      priceId: BUSINESS_PRICE_ID,
    });

    expect((await postWebhook()).status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    expect((await postWebhook()).status).toBe(httpStatus.OK);
    expect((await postWebhook()).status).toBe(httpStatus.OK);

    expect(paddleSdk.subscriptions.cancel).toHaveBeenCalledOnce();
    expect(paddleSdk.adjustments.create).toHaveBeenCalledTimes(2);
  });

  it("cancels a stray trialing checkout without a refund and uses up the owner's trial", async () => {
    await subscribeTeam();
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
    const owner = await prisma.user.findUniqueOrThrow({ where: { id: ownerId } });
    expect(owner.trialUsedAt).toEqual(new Date(PERIOD_START));
  });

  it("fails a stray's delivery while its payment is still settling, and refunds it on the redelivery", async () => {
    await subscribeTeam();
    const stray = `sub-${randomUUID()}`;
    const transactionId = `txn-${randomUUID()}`;
    paddleSdk.transactions.list.mockImplementation(() =>
      asyncIterable([chargedTransaction(transactionId, "paid")]),
    );
    stageDelivery("subscription.created", "2026-07-01T00:05:00.000000Z", {
      paddleSubscriptionId: stray,
      priceId: TEAM_PRICE_ID,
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

  it("cancels a checkout for a team that was deleted", async () => {
    const deleted = await prisma.team.create({
      data: {
        name: "Deleted Plan Team",
        slug: `${slugPrefix}-deleted`,
        deletedAt: new Date("2026-06-30T00:00:00.000Z"),
        members: { create: [{ userId: ownerId, role: "owner" }] },
      },
    });

    try {
      await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {
        customData: { kind: "team_plan", teamId: deleted.id },
        priceId: TEAM_PRICE_ID,
      });

      expect(paddleSdk.subscriptions.cancel).toHaveBeenCalledExactlyOnceWith(subscriptionId, {
        effectiveFrom: "immediately",
      });
      expect(await prisma.teamSubscription.count({ where: { teamId: deleted.id } })).toBe(0);
    } finally {
      await prisma.teamMember.deleteMany({ where: { teamId: deleted.id } });
      await prisma.team.delete({ where: { id: deleted.id } });
    }
  });
});

describe("POST /api/webhooks/paddle transaction events (integration)", () => {
  it.each(["transaction.completed", "transaction.paid", "transaction.created"])(
    "acknowledges %s for a legacy top-up with 200 and changes no team data",
    async (eventType) => {
      const before = await prisma.team.findUnique({ where: { id: teamId } });

      await deliver(eventType, "2026-07-01T00:00:00.000000Z", {
        customData: { kind: "credit_topup", teamId, creditMicroAmount: "5000000" },
      });

      expect(await prisma.team.findUnique({ where: { id: teamId } })).toEqual(before);
      expect(await readSubscription()).toBeNull();
    },
  );
});

describe("POST /api/webhooks/paddle signature verification (integration)", () => {
  const SIGNATURE_TOLERANCE_SECONDS = 5;

  function createdBody(): string {
    return webhookBody("subscription.created", "2026-07-01T00:00:00.000000Z", {
      status: "trialing",
    });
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
      status: "trialing",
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
    const tampered = signed.replace(TEAM_TRIAL_PRICE_ID, BUSINESS_TRIAL_PRICE_ID);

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
