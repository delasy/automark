import { httpStatus } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { settleBackgroundWork } from "../helpers/cloudflare-workers.js";
import { installFetchRoutes } from "../helpers/fetch-routes.js";
import { paddleSubscriptionEventBody, signedPaddleDelivery } from "../helpers/paddle-webhook.js";
import { fakePosthogIngest, type PosthogIngest } from "../helpers/posthog-ingest.js";

const TEAM_PRICE_ID = "pri_posthog_webhook_team";
const BUSINESS_PRICE_ID = "pri_posthog_webhook_business";
const TEAM_YEAR_PRICE_ID = "pri_posthog_webhook_team_year";

const { mockReportError, paddleSdk } = vi.hoisted(() => {
  process.env.PADDLE_TEAM_PLAN_PRODUCT_ID = "pro_posthog_webhook";
  process.env.POSTHOG_KEY = "phc_subscriptionIntegrationToken";

  return {
    mockReportError: vi.fn(),
    paddleSdk: {
      prices: { list: vi.fn() },
      subscriptions: { get: vi.fn(), cancel: vi.fn() },
      transactions: { list: vi.fn() },
    },
  };
});

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
}));

vi.mock("../../src/lib/auth.js", () => ({
  auth: {
    api: { getSession: vi.fn(async () => ({ headers: new Headers(), response: null })) },
    handler: vi.fn(),
  },
}));

vi.mock("@paddle/paddle-node-sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@paddle/paddle-node-sdk")>();
  return {
    ...actual,
    Paddle: class {
      public prices = paddleSdk.prices;
      public subscriptions = paddleSdk.subscriptions;
      public transactions = paddleSdk.transactions;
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

function billedYearly(price: CatalogPrice): CatalogPrice {
  return { ...price, billingCycle: { interval: "year", frequency: 1 } };
}

function asyncIterable<T>(items: readonly T[]): AsyncIterable<T> {
  return {
    async *[Symbol.asyncIterator]() {
      for (const item of items) {
        yield item;
      }
    },
  };
}

function listPrices(): AsyncIterable<CatalogPrice> {
  const prices: CatalogPrice[] = [
    monthlyPrice(TEAM_PRICE_ID, "team_month", "9900"),
    monthlyPrice(BUSINESS_PRICE_ID, "business_month", "24900"),
    billedYearly(monthlyPrice(TEAM_YEAR_PRICE_ID, "team_year", "99000")),
  ];

  return asyncIterable(prices);
}

const { app } = await import("../../src/app.js");
const { prisma } = await import("@huglead/db");
const { derivedUuid } = await import("../../src/lib/idempotency.js");

const PERIOD_START = "2026-07-01T00:00:00.000000Z";
const PERIOD_END = "2026-08-01T00:00:00.000000Z";
const CUSTOMER_ID = `ctm-${randomUUID()}`;
const ownerEmail = `ph-owner-${randomUUID()}@example.com`;

let ownerId: string;
let teamId: string;
let subscriptionId: string;
let ingest: PosthogIngest;

function paddleSubscription(id: string, status: string) {
  return {
    id,
    customerId: CUSTOMER_ID,
    status,
    items: [{ quantity: 1, price: { id: TEAM_PRICE_ID } }],
    currentBillingPeriod: { startsAt: PERIOD_START, endsAt: PERIOD_END },
    scheduledChange: null,
  };
}

interface SubscriptionPayload {
  eventId?: string;
  status?: string;
  priceId?: string;
  quantity?: number;
  scheduledChange?: { action: string; effectiveAt: string } | null;
  customerId?: string;
}

function webhookBody(eventType: string, occurredAt: string, payload: SubscriptionPayload): string {
  return paddleSubscriptionEventBody({
    eventType,
    occurredAt,
    eventId: payload.eventId,
    subscriptionId,
    customerId: payload.customerId ?? CUSTOMER_ID,
    status: payload.status ?? "active",
    priceId: payload.priceId ?? TEAM_PRICE_ID,
    quantity: payload.quantity,
    customData: { kind: "team_plan", teamId },
    currentBillingPeriod: { startsAt: PERIOD_START, endsAt: PERIOD_END },
    scheduledChange: payload.scheduledChange ?? null,
  });
}

async function post(
  eventType: string,
  occurredAt: string,
  payload: SubscriptionPayload = {},
): Promise<Response> {
  return app.request(
    "/api/webhooks/paddle",
    signedPaddleDelivery(webhookBody(eventType, occurredAt, payload)),
  );
}

async function deliver(
  eventType: string,
  occurredAt: string,
  payload: SubscriptionPayload = {},
): Promise<void> {
  const res = await post(eventType, occurredAt, payload);

  expect(res.status).toBe(httpStatus.OK);
  await settleBackgroundWork();
}

async function startSubscription(
  status: "active" | "trialing",
  eventId = `evt-${randomUUID()}`,
): Promise<void> {
  await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", { eventId, status });
}

beforeAll(async () => {
  const owner = await prisma.user.create({
    data: {
      id: randomUUID(),
      email: ownerEmail,
      name: "PostHog Owner",
      emailVerified: true,
      paddleCustomerId: CUSTOMER_ID,
    },
  });
  ownerId = owner.id;

  const team = await prisma.team.create({
    data: {
      name: "PostHog Webhooks Team",
      slug: `phw${randomUUID().slice(0, 6)}-team`,
      members: { create: [{ userId: ownerId, role: "owner" }] },
    },
  });
  teamId = team.id;
});

beforeEach(async () => {
  vi.clearAllMocks();
  paddleSdk.prices.list.mockImplementation(() => listPrices());
  paddleSdk.subscriptions.get.mockImplementation((id: string) =>
    Promise.resolve(paddleSubscription(id, "active")),
  );
  paddleSdk.subscriptions.cancel.mockImplementation((id: string) =>
    Promise.resolve(paddleSubscription(id, "canceled")),
  );
  paddleSdk.transactions.list.mockImplementation(() => asyncIterable([]));
  installFetchRoutes();
  ingest = fakePosthogIngest();

  await prisma.teamSubscription.deleteMany({ where: { teamId } });
  subscriptionId = `sub-${randomUUID()}`;
});

afterEach(async () => {
  await settleBackgroundWork();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await prisma.teamSubscription.deleteMany({ where: { teamId } });
  await prisma.teamMember.deleteMany({ where: { userId: ownerId } });
  await prisma.team.deleteMany({ where: { id: teamId } });
  await prisma.user.deleteMany({ where: { id: ownerId } });
  await prisma.$disconnect();
});

describe("POST /api/webhooks/paddle reports subscription_started (integration)", () => {
  it("sends one subscription_started for the owner when the first subscription arrives active", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {
      status: "active",
      priceId: TEAM_PRICE_ID,
    });

    expect(ingest.captures.map((capture) => capture.event)).toEqual(["subscription_started"]);
    expect(ingest.named("subscription_started")[0]).toMatchObject({
      distinct_id: ownerId,
      timestamp: "2026-07-01T00:00:00.000Z",
    });
  });

  it("carries the plan, billing cycle and team, and sets the person's plan and active status", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {
      status: "active",
      priceId: TEAM_YEAR_PRICE_ID,
    });

    expect(ingest.named("subscription_started")[0]?.properties).toEqual({
      plan: "team",
      billing_interval: "year",
      team_id: teamId,
      $set: { plan: "team", subscription_status: "active" },
      $geoip_disable: true,
    });
  });

  it("derives the event uuid from the Paddle event id", async () => {
    const eventId = `evt-${randomUUID()}`;

    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {
      eventId,
      status: "active",
      priceId: TEAM_PRICE_ID,
    });

    expect(ingest.named("subscription_started")[0]?.uuid).toBe(
      derivedUuid("subscription_started", eventId),
    );
  });

  it("sends nothing for a redelivered activation of the first subscription", async () => {
    const eventId = `evt-${randomUUID()}`;
    const payload = { eventId, status: "active", priceId: TEAM_PRICE_ID };
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", payload);

    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", payload);

    expect(ingest.named("subscription_started")).toHaveLength(1);
  });

  it("sends nothing for a first subscription that arrives past due", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {
      status: "past_due",
      priceId: TEAM_PRICE_ID,
    });

    expect(ingest.captures).toEqual([]);
  });

  it("sends one subscription_started when Paddle delivers subscription.created and subscription.activated together", async () => {
    const responses = await Promise.all([
      post("subscription.created", "2026-07-01T00:00:00.000000Z", { status: "active" }),
      post("subscription.activated", "2026-07-01T00:00:00.000000Z", { status: "active" }),
    ]);
    await settleBackgroundWork();

    expect(responses.map((res) => res.status)).toEqual([200, 200]);
    expect(ingest.named("subscription_started")).toHaveLength(1);
  });

  it("waits for a trialing subscription to become active, then sends one subscription_started", async () => {
    await startSubscription("trialing");
    await deliver("subscription.updated", "2026-07-05T00:00:00.000000Z", { status: "trialing" });
    expect(ingest.captures).toEqual([]);

    const responses = await Promise.all([
      post("subscription.activated", "2026-07-15T00:00:00.000000Z", { status: "active" }),
      post("subscription.updated", "2026-07-15T00:00:01.000000Z", { status: "active" }),
    ]);
    await settleBackgroundWork();

    expect(responses.map((res) => res.status)).toEqual([200, 200]);
    expect(ingest.captures.map((capture) => capture.event)).toEqual(["subscription_started"]);
  });

  it("sends no second subscription_started when a failed renewal is paid after all", async () => {
    await startSubscription("active");
    await deliver("subscription.past_due", "2026-08-01T00:00:00.000000Z", { status: "past_due" });

    await deliver("subscription.updated", "2026-08-03T00:00:00.000000Z", { status: "active" });

    expect(ingest.captures.map((capture) => capture.event)).toEqual(["subscription_started"]);
  });

  it("sends nothing for a subscription whose payer does not own the team", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {
      status: "active",
      customerId: `ctm-${randomUUID()}`,
    });

    expect(paddleSdk.subscriptions.cancel).toHaveBeenCalledExactlyOnceWith(subscriptionId, {
      effectiveFrom: "immediately",
    });
    expect(ingest.captures).toEqual([]);
  });

  it("sends nothing for a subscription whose price maps to no plan", async () => {
    const res = await post("subscription.created", "2026-07-01T00:00:00.000000Z", {
      status: "active",
      priceId: "pri_not_configured",
    });
    await settleBackgroundWork();

    expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    expect(ingest.captures).toEqual([]);
  });
});

describe("POST /api/webhooks/paddle reports subscription_canceled (integration)", () => {
  it("sends one subscription_canceled with the previous status when the subscription is canceled", async () => {
    await startSubscription("active");

    await deliver("subscription.canceled", "2026-08-01T00:00:00.000000Z", { status: "canceled" });

    expect(ingest.named("subscription_canceled")).toHaveLength(1);
    expect(ingest.named("subscription_canceled")[0]).toMatchObject({
      distinct_id: ownerId,
      timestamp: "2026-08-01T00:00:00.000Z",
      properties: {
        plan: "team",
        billing_interval: "month",
        team_id: teamId,
        previous_status: "active",
        $set: { subscription_status: "canceled" },
      },
    });
    expect(ingest.named("subscription_canceled")[0]?.properties).not.toHaveProperty("seats");
  });

  it("carries the annual billing cycle of a canceled yearly subscription", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {
      status: "active",
      priceId: TEAM_YEAR_PRICE_ID,
    });

    await deliver("subscription.canceled", "2027-07-01T00:00:00.000000Z", {
      status: "canceled",
      priceId: TEAM_YEAR_PRICE_ID,
    });

    expect(ingest.named("subscription_canceled")[0]?.properties).toMatchObject({
      plan: "team",
      billing_interval: "year",
      previous_status: "active",
    });
  });

  it("sends nothing for a scheduled cancellation until the subscription is canceled", async () => {
    await startSubscription("active");

    await deliver("subscription.updated", "2026-07-20T00:00:00.000000Z", {
      status: "active",
      scheduledChange: { action: "cancel", effectiveAt: PERIOD_END },
    });

    expect(ingest.named("subscription_canceled")).toEqual([]);
  });

  it("sends nothing for a redelivered cancellation", async () => {
    const eventId = `evt-${randomUUID()}`;
    await startSubscription("active");
    await deliver("subscription.canceled", "2026-07-15T00:00:00.000000Z", {
      eventId,
      status: "canceled",
    });

    await deliver("subscription.canceled", "2026-07-15T00:00:00.000000Z", {
      eventId,
      status: "canceled",
    });

    expect(ingest.named("subscription_canceled")).toHaveLength(1);
  });
});

describe("POST /api/webhooks/paddle sends nothing for changes that are not milestones (integration)", () => {
  it("sends nothing for a plan or seat change", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", { status: "active" });

    await deliver("subscription.updated", "2026-07-10T00:00:00.000000Z", {
      status: "active",
      priceId: BUSINESS_PRICE_ID,
      quantity: 9,
    });

    expect(ingest.captures.map((capture) => capture.event)).toEqual(["subscription_started"]);
  });

  it("sends nothing for a switch from monthly to annual billing", async () => {
    await deliver("subscription.created", "2026-07-01T00:00:00.000000Z", {
      status: "active",
      priceId: TEAM_PRICE_ID,
    });

    await deliver("subscription.updated", "2026-07-10T00:00:00.000000Z", {
      status: "active",
      priceId: TEAM_YEAR_PRICE_ID,
    });

    expect(ingest.captures.map((capture) => capture.event)).toEqual(["subscription_started"]);
  });
});

describe("POST /api/webhooks/paddle when PostHog fails (integration)", () => {
  it("answers the webhook 200 without waiting for PostHog", async () => {
    const { promise: posthogHangs, resolve: releasePosthog } = Promise.withResolvers<Response>();
    ingest.answerWith(() => posthogHangs);

    const res = await post("subscription.created", "2026-07-01T00:00:00.000000Z", {
      status: "active",
    });

    expect(res.status).toBe(httpStatus.OK);
    releasePosthog(Response.json({ status: "Ok" }));
  });

  it("still answers 200 and records the subscription when PostHog answers an error", async () => {
    ingest.answerWith(async () => new Response(null, { status: httpStatus.INTERNAL_SERVER_ERROR }));

    await startSubscription("active");

    expect(await prisma.teamSubscription.findUnique({ where: { teamId } })).toMatchObject({
      status: "active",
    });
  });

  it("reports the PostHog failure to error tracking without the owner's id or email", async () => {
    ingest.answerWith(async () => new Response(null, { status: httpStatus.INTERNAL_SERVER_ERROR }));

    await startSubscription("active");

    expect(mockReportError).toHaveBeenCalledWith(
      expect.objectContaining({ message: "PostHog capture answered HTTP 500" }),
      { extra: { phase: "posthog_capture", event: "subscription_started" } },
    );
    const reported = JSON.stringify(mockReportError.mock.calls);
    expect(reported).not.toContain(ownerId);
    expect(reported).not.toContain(ownerEmail);
  });
});
