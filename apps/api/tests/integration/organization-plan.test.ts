import type { OrganizationSubscription } from "@huglead/db";
import { errors, httpStatus } from "@huglead/shared/constants";
import type {
  ErrorResponse,
  OrganizationPaymentMethodLinkResponse,
  OrganizationPlanCheckoutResponse,
  OrganizationPlanResponse,
  SuccessResponse,
} from "@huglead/shared/dtos";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const PLAN_PRODUCT_ID = "pro_plan_routes";
const PLAN_PRICE_ID = "pri_plan_routes";

const { mockReportError } = vi.hoisted(() => ({ mockReportError: vi.fn() }));

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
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

interface PaddleSdkMock {
  customers: { create: ReturnType<typeof vi.fn>; get: ReturnType<typeof vi.fn> };
  addresses: { create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
  customerPortalSessions: { create: ReturnType<typeof vi.fn> };
  prices: { list: ReturnType<typeof vi.fn> };
  subscriptions: {
    cancel: ReturnType<typeof vi.fn>;
    get: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  transactions: {
    create: ReturnType<typeof vi.fn>;
    get: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  webhooks: { unmarshal: ReturnType<typeof vi.fn> };
}

const { paddleSdk } = vi.hoisted(() => {
  process.env.PADDLE_ORGANIZATION_PLAN_PRODUCT_ID = "pro_plan_routes";

  return {
    paddleSdk: {
      customers: { create: vi.fn(), get: vi.fn() },
      addresses: { create: vi.fn(), update: vi.fn() },
      customerPortalSessions: { create: vi.fn() },
      prices: { list: vi.fn() },
      subscriptions: { cancel: vi.fn(), get: vi.fn(), list: vi.fn(), update: vi.fn() },
      transactions: { create: vi.fn(), get: vi.fn(), list: vi.fn(), update: vi.fn() },
      webhooks: { unmarshal: vi.fn() },
    } satisfies PaddleSdkMock,
  };
});

vi.mock("@paddle/paddle-node-sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@paddle/paddle-node-sdk")>();
  return {
    ...actual,
    Paddle: class {
      public customers = paddleSdk.customers;
      public addresses = paddleSdk.addresses;
      public customerPortalSessions = paddleSdk.customerPortalSessions;
      public prices = paddleSdk.prices;
      public subscriptions = paddleSdk.subscriptions;
      public transactions = paddleSdk.transactions;
      public webhooks = paddleSdk.webhooks;
    },
  };
});

const { app } = await import("../../src/app.js");
const { prisma, repositories } = await import("@huglead/db");
const { ApiError: PaddleApiError } = await import("@paddle/paddle-node-sdk");

const ownerEmail = `plan-owner-${randomUUID()}@example.com`;
const adminEmail = `plan-admin-${randomUUID()}@example.com`;
const memberEmail = `plan-member-${randomUUID()}@example.com`;
const outsiderEmail = `plan-outsider-${randomUUID()}@example.com`;
const slugPrefix = `p${randomUUID().slice(0, 6)}`;

const PERIOD_START = new Date("2026-07-01T00:00:00.000Z");
const PERIOD_END = new Date("2026-08-01T00:00:00.000Z");

let ownerId: string;
let adminId: string;
let memberId: string;
let outsiderId: string;
let organizationId: string;
let fallbackOrganizationId: string;

function authedSession(id: string, email: string) {
  return {
    user: {
      id,
      email,
      name: "Plan Integration",
      emailVerified: true,
      createdAt: new Date("2026-04-01T00:00:00.000Z"),
      updatedAt: new Date("2026-04-01T00:00:00.000Z"),
      image: null,
    },
    session: { id: "s_1", userId: id, expiresAt: new Date("2099-01-01T00:00:00.000Z") },
  };
}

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

const formerPrice: CatalogPrice = {
  ...planPrice,
  id: "pri_plan_routes_former",
  unitPrice: { amount: "10000", currencyCode: "USD" },
};

function listing<T>(items: readonly T[]): AsyncIterable<T> {
  return {
    async *[Symbol.asyncIterator]() {
      for (const item of items) {
        yield item;
      }
    },
  };
}

const BUYER_CUSTOMER_ID = "ctm_buyer";

interface PaddleSubscriptionPayload {
  id?: string;
  customerId?: string;
  status?: string;
  priceId?: string;
  scheduledChange?: { action: string; effectiveAt: string; resumeAt: string | null } | null;
  customData?: unknown;
}

function paddleSubscription(payload: PaddleSubscriptionPayload = {}) {
  return {
    id: payload.id ?? "sub_plan_routes",
    customerId: payload.customerId ?? BUYER_CUSTOMER_ID,
    status: payload.status ?? "active",
    items: [{ quantity: 1, price: { id: payload.priceId ?? PLAN_PRICE_ID } }],
    currentBillingPeriod: {
      startsAt: PERIOD_START.toISOString(),
      endsAt: PERIOD_END.toISOString(),
    },
    scheduledChange: payload.scheduledChange ?? null,
    customData: payload.customData ?? null,
  };
}

function paddleServiceError() {
  return new PaddleApiError(
    {
      type: "api_error",
      code: "internal_error",
      detail: "Paddle is down.",
      documentation_url: "https://developer.paddle.com/errors/shared/internal_error",
    },
    null,
  );
}

function paddleRefusal(code: string) {
  return new PaddleApiError(
    {
      type: "request_error",
      code,
      detail: "Paddle refused the change.",
      documentation_url: `https://developer.paddle.com/errors/transactions/${code}`,
    },
    null,
  );
}

interface SubscriptionRowOverrides {
  status?: OrganizationSubscription["status"];
  pendingCancel?: boolean;
  pendingEffectiveAt?: Date | null;
}

async function seedSubscription(
  overrides: SubscriptionRowOverrides = {},
): Promise<OrganizationSubscription> {
  await prisma.organizationSubscription.deleteMany({ where: { organizationId } });

  return repositories.organizationSubscription.create({
    organizationId,
    plan: "organization",
    billingInterval: "month",
    paddleSubscriptionId: "sub_plan_routes",
    status: overrides.status ?? "active",
    currentPeriodStart: PERIOD_START,
    currentPeriodEnd: PERIOD_END,
    pendingCancel: overrides.pendingCancel ?? false,
    pendingEffectiveAt: overrides.pendingEffectiveAt ?? null,
  });
}

async function readSubscription(): Promise<OrganizationSubscription | null> {
  return repositories.organizationSubscription.findByOrganizationId(organizationId);
}

const scheduledCancel = {
  action: "cancel",
  effectiveAt: PERIOD_END.toISOString(),
  resumeAt: null,
};

const deleteReq: RequestInit = { method: "DELETE" };

const postReq: RequestInit = { method: "POST" };

const billingAddress = {
  name: "Huglead Inc",
  country: "US",
  line1: "1 Market St",
  city: "San Francisco",
  postalCode: "94105",
};

beforeAll(async () => {
  const [owner, admin, member, outsider] = await Promise.all([
    prisma.user.create({
      data: {
        id: randomUUID(),
        email: ownerEmail,
        name: "Owner",
        emailVerified: true,
        paddleCustomerId: BUYER_CUSTOMER_ID,
      },
    }),
    prisma.user.create({
      data: { id: randomUUID(), email: adminEmail, name: "Admin", emailVerified: true },
    }),
    prisma.user.create({
      data: { id: randomUUID(), email: memberEmail, name: "Member", emailVerified: true },
    }),
    prisma.user.create({
      data: { id: randomUUID(), email: outsiderEmail, name: "Outsider", emailVerified: true },
    }),
  ]);
  ownerId = owner.id;
  adminId = admin.id;
  memberId = member.id;
  outsiderId = outsider.id;

  const organization = await prisma.organization.create({
    data: {
      name: "Plan Organization",
      slug: `${slugPrefix}-organization`,
      members: {
        create: [
          { userId: ownerId, role: "owner" },
          { userId: adminId, role: "admin" },
          { userId: memberId, role: "member" },
        ],
      },
      billingAddress: { create: billingAddress },
    },
  });
  organizationId = organization.id;

  const fallback = await prisma.organization.create({
    data: {
      name: "Plan Fallback",
      slug: `${slugPrefix}-fallback`,
      members: { create: [{ userId: ownerId, role: "owner" }] },
    },
  });
  fallbackOrganizationId = fallback.id;
});

afterAll(async () => {
  const userIds = [ownerId, adminId, memberId, outsiderId];
  await prisma.organizationSubscription.deleteMany({
    where: { organizationId: { in: [organizationId, fallbackOrganizationId] } },
  });
  await prisma.billingAddress.deleteMany({ where: { organizationId } });
  await prisma.organizationMember.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.organization.deleteMany({
    where: { id: { in: [organizationId, fallbackOrganizationId] } },
  });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

beforeEach(async () => {
  mockGetSession.mockReset();
  mockGetSession.mockResolvedValue(null);
  vi.clearAllMocks();

  paddleSdk.prices.list.mockImplementation(() => listing([planPrice]));
  paddleSdk.subscriptions.get.mockResolvedValue(paddleSubscription());
  paddleSdk.subscriptions.list.mockImplementation(() => listing([]));
  paddleSdk.subscriptions.update.mockResolvedValue(paddleSubscription());
  paddleSdk.subscriptions.cancel.mockResolvedValue(
    paddleSubscription({ scheduledChange: scheduledCancel }),
  );
  paddleSdk.customers.create.mockResolvedValue({ id: BUYER_CUSTOMER_ID, email: ownerEmail });
  paddleSdk.customers.get.mockResolvedValue({ id: BUYER_CUSTOMER_ID, email: ownerEmail });
  paddleSdk.addresses.create.mockResolvedValue({ id: "add_owner" });
  paddleSdk.addresses.update.mockResolvedValue({ id: "add_owner" });
  paddleSdk.transactions.create.mockResolvedValue({ id: "txn_plan_1" });
  paddleSdk.transactions.list.mockImplementation(() => listing([]));
  paddleSdk.transactions.update.mockResolvedValue({ status: "canceled" });
  paddleSdk.customerPortalSessions.create.mockResolvedValue({
    urls: {
      general: { overview: "https://portal.example/overview" },
      subscriptions: [
        {
          id: "sub_plan_routes",
          cancelSubscription: "https://portal.example/sub/cancel",
          updateSubscriptionPaymentMethod: "https://portal.example/sub/card",
        },
      ],
    },
  });

  await prisma.organizationSubscription.deleteMany({ where: { organizationId } });
});

describe("the retired plan routes (integration)", () => {
  it.each([
    { method: "GET", path: () => "/api/plans" },
    {
      method: "PUT",
      path: () => `/api/organizations/${organizationId}/subscription/onboarding-plan`,
    },
    { method: "PATCH", path: () => `/api/organizations/${organizationId}/subscription/plan` },
    { method: "PATCH", path: () => `/api/organizations/${organizationId}/subscription/interval` },
  ])("answers 404 to the owner for $method $path", async ({ method, path }) => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    const before = await seedSubscription();

    const res = await app.request(path(), { method });

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(await readSubscription()).toEqual(before);
  });
});

describe("GET /api/organizations/:organizationId/subscription (integration)", () => {
  it("reports an organization without a subscription as restricted, with nothing else to say", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/organizations/${organizationId}/subscription`);

    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as OrganizationPlanResponse).data).toEqual({
      accessState: "restricted",
      status: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      cancelsAt: null,
      canManage: true,
    });
  });

  it("reports an active subscription with the date it renews", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription();

    const res = await app.request(`/api/organizations/${organizationId}/subscription`);

    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as OrganizationPlanResponse).data).toEqual({
      accessState: "normal",
      status: "active",
      currentPeriodStart: PERIOD_START.toISOString(),
      currentPeriodEnd: PERIOD_END.toISOString(),
      cancelsAt: null,
      canManage: true,
    });
  });

  it.each([
    { status: "trialing", accessState: "normal" },
    { status: "past_due", accessState: "normal" },
    { status: "paused", accessState: "restricted" },
    { status: "canceled", accessState: "restricted" },
  ] as const)("reads a $status subscription as $accessState access", async (expected) => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ status: expected.status });

    const res = await app.request(`/api/organizations/${organizationId}/subscription`);

    expect(((await res.json()) as OrganizationPlanResponse).data).toMatchObject(expected);
  });

  it("returns 402 ORGANIZATION_ACCESS_RESTRICTED to an admin while the organization has no subscription", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));

    const res = await app.request(`/api/organizations/${organizationId}/subscription`);

    expect(res.status).toBe(httpStatus.PAYMENT_REQUIRED);
    expect(((await res.json()) as ErrorResponse).message).toBe(
      errors.ORGANIZATION_ACCESS_RESTRICTED,
    );
  });

  it("lets an admin read the subscription read-only", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));
    await seedSubscription();

    const res = await app.request(`/api/organizations/${organizationId}/subscription`);

    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as OrganizationPlanResponse).data.canManage).toBe(false);
  });

  it("returns 403 FORBIDDEN for a plain member", async () => {
    mockGetSession.mockResolvedValue(authedSession(memberId, memberEmail));
    await seedSubscription();

    const res = await app.request(`/api/organizations/${organizationId}/subscription`);

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.FORBIDDEN);
  });

  it("returns 404 NOT_FOUND when the caller is not an organization member", async () => {
    mockGetSession.mockResolvedValue(authedSession(outsiderId, outsiderEmail));

    const res = await app.request(`/api/organizations/${organizationId}/subscription`);

    expect(res.status).toBe(httpStatus.NOT_FOUND);
  });
});

describe("POST /api/organizations/:organizationId/subscription/checkout (integration)", () => {
  it.each([
    { name: "an organization that never subscribed", seed: null },
    { name: "an organization whose subscription ended", seed: { status: "canceled" } as const },
  ])("opens a checkout on the plan's price at quantity 1 for $name", async ({ seed }) => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    const before = seed === null ? null : await seedSubscription(seed);

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/checkout`,
      postReq,
    );

    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as OrganizationPlanCheckoutResponse).data).toEqual({
      transactionId: "txn_plan_1",
    });
    expect(paddleSdk.prices.list).toHaveBeenCalledWith({
      productId: [PLAN_PRODUCT_ID],
      status: ["active"],
    });
    expect(paddleSdk.transactions.create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        customerId: BUYER_CUSTOMER_ID,
        addressId: "add_owner",
        customData: { kind: "organization_plan", organizationId },
        items: [{ priceId: PLAN_PRICE_ID, quantity: 1 }],
      }),
    );
    expect(await readSubscription()).toEqual(before);
  });

  it("opens a checkout at $99, not at the former $100 price Paddle still lists first", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    paddleSdk.prices.list.mockImplementation(() => listing([formerPrice, planPrice]));

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/checkout`,
      postReq,
    );

    expect(res.status).toBe(httpStatus.OK);
    expect(paddleSdk.transactions.create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ items: [{ priceId: PLAN_PRICE_ID, quantity: 1 }] }),
    );
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("opens a checkout for a buyer whose stored customer and address are from another Paddle account", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await repositories.user.setPaddleCustomerId(ownerId, "ctm_sandbox");
    await repositories.paddleAddress.set(ownerId, organizationId, "add_sandbox");
    paddleSdk.customers.get.mockRejectedValueOnce(paddleRefusal("entity_not_found"));
    paddleSdk.addresses.update.mockRejectedValueOnce(paddleRefusal("entity_not_found"));
    paddleSdk.addresses.create.mockResolvedValueOnce({ id: "add_live" });

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/checkout`,
      postReq,
    );

    expect(res.status).toBe(httpStatus.OK);
    expect(paddleSdk.transactions.create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ customerId: BUYER_CUSTOMER_ID, addressId: "add_live" }),
    );
    await expect(
      repositories.paddleAddress.findByUserAndOrganization(ownerId, organizationId),
    ).resolves.toMatchObject({ paddleAddressId: "add_live" });
  });

  it("returns 502 PAYMENT_PROVIDER_UNAVAILABLE when Paddle lists only the former $100 price", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    paddleSdk.prices.list.mockImplementation(() => listing([formerPrice]));

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/checkout`,
      postReq,
    );

    expect(res.status).toBe(httpStatus.BAD_GATEWAY);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.PAYMENT_PROVIDER_UNAVAILABLE);
    expect(paddleSdk.transactions.create).not.toHaveBeenCalled();
  });

  it("returns 502 PAYMENT_PROVIDER_UNAVAILABLE and reports what differs when Paddle's price is not the plan's", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    paddleSdk.prices.list.mockImplementation(() =>
      listing([{ ...planPrice, unitPrice: { amount: "12000", currencyCode: "USD" } }]),
    );

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/checkout`,
      postReq,
    );

    expect(res.status).toBe(httpStatus.BAD_GATEWAY);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.PAYMENT_PROVIDER_UNAVAILABLE);
    expect(mockReportError).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Paddle price does not match the plan" }),
      {
        extra: {
          phase: "organization_plan_price_catalog",
          paddlePriceId: PLAN_PRICE_ID,
          mismatches: ["amount is 12000, not 9900"],
        },
      },
    );
    expect(paddleSdk.transactions.create).not.toHaveBeenCalled();
  });

  it("returns 502 PAYMENT_PROVIDER_UNAVAILABLE when Paddle cannot be reached", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    paddleSdk.transactions.create.mockRejectedValue(paddleServiceError());

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/checkout`,
      postReq,
    );

    expect(res.status).toBe(httpStatus.BAD_GATEWAY);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.PAYMENT_PROVIDER_UNAVAILABLE);
    expect(await readSubscription()).toBeNull();
  });

  it.each(["trialing", "active", "past_due", "paused"] as const)(
    "returns 409 CONFLICT when the organization already has a subscription that is %s",
    async (status) => {
      mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
      await seedSubscription({ status });

      const res = await app.request(
        `/api/organizations/${organizationId}/subscription/checkout`,
        postReq,
      );

      expect(res.status).toBe(httpStatus.CONFLICT);
      expect(((await res.json()) as ErrorResponse).message).toBe(errors.CONFLICT);
      expect(paddleSdk.transactions.create).not.toHaveBeenCalled();
    },
  );

  it.each([
    { paddleStatus: "active", name: "never subscribed", seed: null },
    { paddleStatus: "past_due", name: "never subscribed", seed: null },
    { paddleStatus: "paused", name: "never subscribed", seed: null },
    { paddleStatus: "trialing", name: "never subscribed", seed: null },
    { paddleStatus: "active", name: "has ended", seed: { status: "canceled" } as const },
  ])(
    "returns 409 SUBSCRIPTION_CONFIRMING while Paddle holds a subscription that is $paddleStatus and our record says the organization $name",
    async ({ paddleStatus, seed }) => {
      mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
      const before = seed === null ? null : await seedSubscription(seed);
      paddleSdk.subscriptions.list.mockImplementation(() =>
        listing([
          paddleSubscription({
            id: "sub_paid_unconfirmed",
            status: paddleStatus,
            customData: { kind: "organization_plan", organizationId },
          }),
        ]),
      );

      const res = await app.request(
        `/api/organizations/${organizationId}/subscription/checkout`,
        postReq,
      );

      expect(res.status).toBe(httpStatus.CONFLICT);
      expect(((await res.json()) as ErrorResponse).message).toBe(errors.SUBSCRIPTION_CONFIRMING);
      expect(paddleSdk.subscriptions.list).toHaveBeenCalledWith({
        customerId: [BUYER_CUSTOMER_ID],
      });
      expect(paddleSdk.transactions.create).not.toHaveBeenCalled();
      expect(await readSubscription()).toEqual(before);
    },
  );

  it("opens a checkout again once the organization's subscription ended in Paddle too, whatever the customer's other organizations pay for", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ status: "canceled" });
    paddleSdk.subscriptions.list.mockImplementation(() =>
      listing([
        paddleSubscription({
          status: "canceled",
          customData: { kind: "organization_plan", organizationId },
        }),
        paddleSubscription({
          id: "sub_other_organization",
          customData: { kind: "organization_plan", organizationId: fallbackOrganizationId },
        }),
      ]),
    );

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/checkout`,
      postReq,
    );

    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as OrganizationPlanCheckoutResponse).data).toEqual({
      transactionId: "txn_plan_1",
    });
  });

  it("returns 502 and opens no checkout when Paddle cannot say whether the organization already pays", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    paddleSdk.subscriptions.list.mockImplementation(() => ({
      [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(paddleServiceError()) }),
    }));

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/checkout`,
      postReq,
    );

    expect(res.status).toBe(httpStatus.BAD_GATEWAY);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.PAYMENT_PROVIDER_UNAVAILABLE);
    expect(mockReportError).toHaveBeenCalledWith(
      expect.objectContaining({ name: "PaddleProviderError" }),
      expect.objectContaining({
        extra: expect.objectContaining({ phase: "organization_plan_subscription_lookup_paddle" }),
      }),
    );
    expect(paddleSdk.transactions.create).not.toHaveBeenCalled();
  });

  it("cancels the organization's earlier unpaid checkout, so only the new one can be paid", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    paddleSdk.transactions.list.mockImplementation(() =>
      listing([
        {
          id: "txn_earlier",
          status: "ready",
          customData: { kind: "organization_plan", organizationId },
        },
        {
          id: "txn_other_organization",
          status: "ready",
          customData: { kind: "organization_plan", organizationId: fallbackOrganizationId },
        },
      ]),
    );

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/checkout`,
      postReq,
    );

    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as OrganizationPlanCheckoutResponse).data).toEqual({
      transactionId: "txn_plan_1",
    });
    expect(paddleSdk.transactions.update).toHaveBeenCalledExactlyOnceWith("txn_earlier", {
      status: "canceled",
    });
  });

  it("cancels an unpaid checkout opened before the rename, and never sells beside a subscription from then", async () => {
    const customData = { kind: "team_plan", teamId: organizationId };
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    paddleSdk.transactions.list.mockImplementation(() =>
      listing([{ id: "txn_former", status: "ready", customData }]),
    );
    paddleSdk.subscriptions.list.mockImplementation(() =>
      listing([paddleSubscription({ customData })]),
    );

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/checkout`,
      postReq,
    );

    expect(paddleSdk.transactions.update).toHaveBeenCalledExactlyOnceWith("txn_former", {
      status: "canceled",
    });
    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.SUBSCRIPTION_CONFIRMING);
    expect(paddleSdk.transactions.create).not.toHaveBeenCalled();
  });

  it("returns 409 PAYMENT_IN_PROGRESS while an earlier checkout is being paid, and opens a new one once that payment failed", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    paddleSdk.transactions.list.mockImplementation(() =>
      listing([
        {
          id: "txn_earlier",
          status: "ready",
          customData: { kind: "organization_plan", organizationId },
        },
      ]),
    );
    paddleSdk.transactions.update.mockRejectedValueOnce(
      paddleRefusal("transaction_immutable_while_processing_payment"),
    );

    const refused = await app.request(
      `/api/organizations/${organizationId}/subscription/checkout`,
      postReq,
    );

    expect(refused.status).toBe(httpStatus.CONFLICT);
    expect(((await refused.json()) as ErrorResponse).message).toBe(errors.PAYMENT_IN_PROGRESS);
    expect(paddleSdk.transactions.create).not.toHaveBeenCalled();

    const retried = await app.request(
      `/api/organizations/${organizationId}/subscription/checkout`,
      postReq,
    );

    expect(retried.status).toBe(httpStatus.OK);
    expect(((await retried.json()) as OrganizationPlanCheckoutResponse).data).toEqual({
      transactionId: "txn_plan_1",
    });
  });

  it("returns 409 SUBSCRIPTION_CONFIRMING when the organization already pays, even while another checkout is being paid", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    paddleSdk.transactions.list.mockImplementation(() =>
      listing([
        {
          id: "txn_earlier",
          status: "ready",
          customData: { kind: "organization_plan", organizationId },
        },
      ]),
    );
    paddleSdk.transactions.update.mockRejectedValueOnce(
      paddleRefusal("transaction_immutable_while_processing_payment"),
    );
    paddleSdk.subscriptions.list.mockImplementation(() =>
      listing([paddleSubscription({ customData: { kind: "organization_plan", organizationId } })]),
    );

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/checkout`,
      postReq,
    );

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.SUBSCRIPTION_CONFIRMING);
    expect(paddleSdk.transactions.create).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: "was paid a moment ago",
      status: "ready",
      refusal: "transaction_invalid_status_change",
      now: "paid",
    },
    {
      name: "was paid and processed a moment ago",
      status: "ready",
      refusal: "transaction_invalid_status_change",
      now: "completed",
    },
    { name: "is paid and not processed yet", status: "paid", refusal: null, now: "paid" },
  ])(
    "returns 409 SUBSCRIPTION_CONFIRMING and opens no checkout when an earlier one $name",
    async ({ status, refusal, now }) => {
      mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
      const earlier = {
        id: "txn_earlier",
        customData: { kind: "organization_plan", organizationId },
      };
      paddleSdk.transactions.list.mockImplementation(() => listing([{ ...earlier, status }]));
      paddleSdk.transactions.get.mockResolvedValue({ ...earlier, status: now });

      if (refusal !== null) {
        paddleSdk.transactions.update.mockRejectedValue(paddleRefusal(refusal));
      }

      const res = await app.request(
        `/api/organizations/${organizationId}/subscription/checkout`,
        postReq,
      );

      expect(res.status).toBe(httpStatus.CONFLICT);
      expect(((await res.json()) as ErrorResponse).message).toBe(errors.SUBSCRIPTION_CONFIRMING);
      expect(paddleSdk.transactions.update).toHaveBeenCalledTimes(refusal === null ? 0 : 1);
      expect(paddleSdk.transactions.create).not.toHaveBeenCalled();
    },
  );

  it.each([
    {
      call: "list the organization's checkouts",
      fail: () => {
        paddleSdk.transactions.list.mockImplementation(() => ({
          [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(paddleServiceError()) }),
        }));
      },
    },
    {
      call: "cancel the earlier checkout",
      fail: () => {
        paddleSdk.transactions.list.mockImplementation(() =>
          listing([
            {
              id: "txn_earlier",
              status: "ready",
              customData: { kind: "organization_plan", organizationId },
            },
          ]),
        );
        paddleSdk.transactions.update.mockRejectedValue(paddleServiceError());
      },
    },
  ])("returns 502 and opens no checkout when Paddle cannot $call", async ({ fail }) => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    fail();

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/checkout`,
      postReq,
    );

    expect(res.status).toBe(httpStatus.BAD_GATEWAY);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.PAYMENT_PROVIDER_UNAVAILABLE);
    expect(mockReportError).toHaveBeenCalledWith(
      expect.objectContaining({ name: "PaddleProviderError" }),
      expect.objectContaining({
        extra: expect.objectContaining({ phase: "organization_plan_close_checkouts_paddle" }),
      }),
    );
    expect(paddleSdk.transactions.create).not.toHaveBeenCalled();
  });

  it("returns 400 BILLING_ADDRESS_REQUIRED when the organization has no billing address", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await prisma.billingAddress.deleteMany({ where: { organizationId } });

    try {
      const res = await app.request(
        `/api/organizations/${organizationId}/subscription/checkout`,
        postReq,
      );

      expect(res.status).toBe(httpStatus.BAD_REQUEST);
      expect(((await res.json()) as ErrorResponse).message).toBe(errors.BILLING_ADDRESS_REQUIRED);
      expect(paddleSdk.transactions.create).not.toHaveBeenCalled();
    } finally {
      await prisma.billingAddress.create({ data: { organizationId, ...billingAddress } });
    }
  });

  it("returns 403 FORBIDDEN for an admin, since only the owner subscribes", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));
    await seedSubscription();

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/checkout`,
      postReq,
    );

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(paddleSdk.transactions.create).not.toHaveBeenCalled();
  });

  it("returns 404 NOT_FOUND for an organization that does not exist", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(
      `/api/organizations/${randomUUID()}/subscription/checkout`,
      postReq,
    );

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(paddleSdk.transactions.create).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/organizations/:organizationId/subscription (integration)", () => {
  it.each(["active", "trialing", "past_due"] as const)(
    "schedules Paddle's cancel of a subscription that is %s for the period end and keeps access until then",
    async (status) => {
      mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
      await seedSubscription({ status });
      paddleSdk.subscriptions.cancel.mockResolvedValue(
        paddleSubscription({ status, scheduledChange: scheduledCancel }),
      );

      const res = await app.request(`/api/organizations/${organizationId}/subscription`, deleteReq);

      expect(res.status).toBe(httpStatus.OK);
      expect(((await res.json()) as OrganizationPlanResponse).data).toMatchObject({
        accessState: "normal",
        cancelsAt: PERIOD_END.toISOString(),
      });
      expect(paddleSdk.subscriptions.cancel).toHaveBeenCalledWith("sub_plan_routes", {
        effectiveFrom: "next_billing_period",
      });
      expect(await readSubscription()).toMatchObject({
        status,
        pendingCancel: true,
        pendingEffectiveAt: PERIOD_END,
      });
    },
  );

  it.each([
    {
      name: "a cancellation is already scheduled",
      seed: { pendingCancel: true, pendingEffectiveAt: PERIOD_END },
    },
    { name: "the subscription is paused", seed: { status: "paused" } as const },
    { name: "the subscription has ended", seed: { status: "canceled" } as const },
  ])("returns 409 CONFLICT when $name", async ({ seed }) => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription(seed);

    const res = await app.request(`/api/organizations/${organizationId}/subscription`, deleteReq);

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.CONFLICT);
    expect(paddleSdk.subscriptions.cancel).not.toHaveBeenCalled();
  });

  it("returns 502 and schedules nothing when Paddle refuses the cancellation", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    const before = await seedSubscription();
    paddleSdk.subscriptions.cancel.mockRejectedValue(paddleServiceError());

    const res = await app.request(`/api/organizations/${organizationId}/subscription`, deleteReq);

    expect(res.status).toBe(httpStatus.BAD_GATEWAY);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.PAYMENT_PROVIDER_UNAVAILABLE);
    expect(await readSubscription()).toEqual(before);
  });

  it("returns 404 NOT_FOUND when the organization never subscribed", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/organizations/${organizationId}/subscription`, deleteReq);

    expect(res.status).toBe(httpStatus.NOT_FOUND);
  });

  it("returns 403 FORBIDDEN for an admin", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));
    await seedSubscription();

    const res = await app.request(`/api/organizations/${organizationId}/subscription`, deleteReq);

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(paddleSdk.subscriptions.cancel).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/organizations/:organizationId/subscription/pending (integration)", () => {
  it("removes the scheduled cancel in Paddle, so the subscription renews again", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ pendingCancel: true, pendingEffectiveAt: PERIOD_END });

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/pending`,
      deleteReq,
    );

    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as OrganizationPlanResponse).data).toMatchObject({
      accessState: "normal",
      cancelsAt: null,
      currentPeriodEnd: PERIOD_END.toISOString(),
    });
    expect(paddleSdk.subscriptions.update).toHaveBeenCalledWith("sub_plan_routes", {
      scheduledChange: null,
    });
    expect(await readSubscription()).toMatchObject({
      pendingCancel: false,
      pendingEffectiveAt: null,
    });
  });

  it("returns 502 and keeps the cancellation scheduled when Paddle refuses to remove it", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    const before = await seedSubscription({ pendingCancel: true, pendingEffectiveAt: PERIOD_END });
    paddleSdk.subscriptions.update.mockRejectedValue(paddleServiceError());

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/pending`,
      deleteReq,
    );

    expect(res.status).toBe(httpStatus.BAD_GATEWAY);
    expect(await readSubscription()).toEqual(before);
  });

  it("returns 409 CONFLICT when no cancellation is scheduled", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription();

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/pending`,
      deleteReq,
    );

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.CONFLICT);
    expect(paddleSdk.subscriptions.update).not.toHaveBeenCalled();
  });

  it("returns 403 FORBIDDEN for an admin", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));
    await seedSubscription({ pendingCancel: true, pendingEffectiveAt: PERIOD_END });

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/pending`,
      deleteReq,
    );

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(paddleSdk.subscriptions.update).not.toHaveBeenCalled();
  });
});

describe("POST /api/organizations/:organizationId/subscription/payment-method (integration)", () => {
  it.each(["active", "trialing", "past_due"] as const)(
    "links to the card behind a subscription that is %s for the customer being charged",
    async (status) => {
      mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
      await seedSubscription({ status });

      const res = await app.request(
        `/api/organizations/${organizationId}/subscription/payment-method`,
        postReq,
      );

      expect(res.status).toBe(httpStatus.OK);
      const json = (await res.json()) as OrganizationPaymentMethodLinkResponse;
      expect(json.data.url).toBe("https://portal.example/sub/card");
      expect(paddleSdk.subscriptions.get).toHaveBeenCalledWith("sub_plan_routes");
      expect(paddleSdk.customerPortalSessions.create).toHaveBeenCalledWith(BUYER_CUSTOMER_ID, [
        "sub_plan_routes",
      ]);
    },
  );

  it("returns 404 for an owner who is not the Paddle customer being charged", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription();
    paddleSdk.subscriptions.get.mockResolvedValue(
      paddleSubscription({ customerId: "ctm_someone_else" }),
    );

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/payment-method`,
      postReq,
    );

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(paddleSdk.customerPortalSessions.create).not.toHaveBeenCalled();
  });

  it("still links the card while a cancellation is scheduled", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ pendingCancel: true, pendingEffectiveAt: PERIOD_END });

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/payment-method`,
      postReq,
    );

    expect(res.status).toBe(httpStatus.OK);
  });

  it("returns 409 CONFLICT while the subscription is paused, since a new card cannot resume it", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ status: "paused" });

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/payment-method`,
      postReq,
    );

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.CONFLICT);
    expect(paddleSdk.customerPortalSessions.create).not.toHaveBeenCalled();
  });

  it("returns 404 NOT_FOUND for an organization without a subscription-backed payment method", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/payment-method`,
      postReq,
    );

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(paddleSdk.customerPortalSessions.create).not.toHaveBeenCalled();
  });

  it("returns 502 PAYMENT_PROVIDER_UNAVAILABLE when Paddle refuses the link", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ status: "past_due" });
    paddleSdk.customerPortalSessions.create.mockRejectedValue(paddleServiceError());

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/payment-method`,
      postReq,
    );

    expect(res.status).toBe(httpStatus.BAD_GATEWAY);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.PAYMENT_PROVIDER_UNAVAILABLE);
  });

  it("returns 403 FORBIDDEN for an admin, since a payment instrument is not an admin surface", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));
    await seedSubscription();

    const res = await app.request(
      `/api/organizations/${organizationId}/subscription/payment-method`,
      postReq,
    );

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(paddleSdk.customerPortalSessions.create).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/organizations/:organizationId with a subscription (integration)", () => {
  it("ends the Paddle subscription immediately and marks the row canceled", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    const doomed = await prisma.organization.create({
      data: {
        name: "Plan Doomed",
        slug: `${slugPrefix}-doomed`,
        members: { create: [{ userId: ownerId, role: "owner" }] },
        subscription: {
          create: {
            plan: "organization",
            paddleSubscriptionId: "sub_plan_doomed",
            status: "active",
            currentPeriodStart: PERIOD_START,
            currentPeriodEnd: PERIOD_END,
          },
        },
      },
    });

    try {
      const res = await app.request(`/api/organizations/${doomed.id}`, deleteReq);

      expect(res.status).toBe(httpStatus.OK);
      expect(((await res.json()) as SuccessResponse).success).toBe(true);
      expect(paddleSdk.subscriptions.cancel).toHaveBeenCalledWith("sub_plan_doomed", {
        effectiveFrom: "immediately",
      });
      expect(
        await prisma.organizationSubscription.findFirst({ where: { organizationId: doomed.id } }),
      ).toMatchObject({ status: "canceled", pendingCancel: false, pendingEffectiveAt: null });
    } finally {
      await prisma.organizationSubscription.deleteMany({ where: { organizationId: doomed.id } });
      await prisma.organizationMember.deleteMany({ where: { organizationId: doomed.id } });
      await prisma.organization.deleteMany({ where: { id: doomed.id } });
    }
  });
});
