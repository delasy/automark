import type { TeamSubscription } from "@automark/db";
import type {
  BillingInterval,
  SelfServeTeamPlanKey,
  TeamPlanKey,
} from "@automark/shared/constants";
import { errors, httpStatus, planLimits, selfServePlanKeys } from "@automark/shared/constants";
import type {
  ErrorResponse,
  PlanCatalogResponse,
  SuccessResponse,
  TeamPaymentMethodLinkResponse,
  TeamPlanCheckoutResponse,
  TeamPlanResponse,
} from "@automark/shared/dtos";
import type {
  ChangeTeamBillingIntervalBody,
  ChangeTeamPlanBody,
  SelectOnboardingPlanBody,
  TeamPlanCheckoutBody,
} from "@automark/shared/validators";
import fc from "fast-check";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const PLAN_PRODUCT_ID = "pro_plan_routes";
const SOLO_PRICE_ID = "pri_plan_routes_solo";
const SOLO_TRIAL_PRICE_ID = "pri_plan_routes_solo_trial";
const TEAM_PRICE_ID = "pri_plan_routes_team";
const TEAM_TRIAL_PRICE_ID = "pri_plan_routes_team_trial";
const BUSINESS_PRICE_ID = "pri_plan_routes_business";
const BUSINESS_TRIAL_PRICE_ID = "pri_plan_routes_business_trial";
const SOLO_YEAR_PRICE_ID = "pri_plan_routes_solo_year";
const SOLO_YEAR_TRIAL_PRICE_ID = "pri_plan_routes_solo_year_trial";
const TEAM_YEAR_PRICE_ID = "pri_plan_routes_team_year";
const TEAM_YEAR_TRIAL_PRICE_ID = "pri_plan_routes_team_year_trial";
const BUSINESS_YEAR_PRICE_ID = "pri_plan_routes_business_year";
const BUSINESS_YEAR_TRIAL_PRICE_ID = "pri_plan_routes_business_year_trial";
const LEGACY_STARTER_PRICE_ID = "pri_plan_routes_legacy_starter";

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
    update: ReturnType<typeof vi.fn>;
  };
  transactions: { create: ReturnType<typeof vi.fn> };
  webhooks: { unmarshal: ReturnType<typeof vi.fn> };
}

const { paddleSdk } = vi.hoisted(() => {
  process.env.PADDLE_TEAM_PLAN_PRODUCT_ID = "pro_plan_routes";

  return {
    paddleSdk: {
      customers: { create: vi.fn(), get: vi.fn() },
      addresses: { create: vi.fn(), update: vi.fn() },
      customerPortalSessions: { create: vi.fn() },
      prices: { list: vi.fn() },
      subscriptions: { cancel: vi.fn(), get: vi.fn(), update: vi.fn() },
      transactions: { create: vi.fn() },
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
const { prisma, repositories } = await import("@automark/db");
const { ApiError: PaddleApiError } = await import("@paddle/paddle-node-sdk");

const ownerEmail = `plan-owner-${randomUUID()}@example.com`;
const adminEmail = `plan-admin-${randomUUID()}@example.com`;
const memberEmail = `plan-member-${randomUUID()}@example.com`;
const outsiderEmail = `plan-outsider-${randomUUID()}@example.com`;
const slugPrefix = `p${randomUUID().slice(0, 6)}`;

const PERIOD_START = new Date("2026-07-01T00:00:00.000Z");
const PERIOD_END = new Date("2026-08-01T00:00:00.000Z");
const ACTIVE_MEMBERS = 3;

let ownerId: string;
let adminId: string;
let memberId: string;
let outsiderId: string;
let teamId: string;
let fallbackTeamId: string;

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

function billedYearly(price: CatalogPrice): CatalogPrice {
  return { ...price, billingCycle: { interval: "year", frequency: 1 } };
}

function catalogPrices(): CatalogPrice[] {
  return [
    monthlyPrice(SOLO_PRICE_ID, "solo_month", "2000"),
    trialPrice(SOLO_TRIAL_PRICE_ID, "solo_month_trial", "2000"),
    monthlyPrice(TEAM_PRICE_ID, "team_month", "9900"),
    trialPrice(TEAM_TRIAL_PRICE_ID, "team_month_trial", "9900"),
    monthlyPrice(BUSINESS_PRICE_ID, "business_month", "24900"),
    trialPrice(BUSINESS_TRIAL_PRICE_ID, "business_month_trial", "24900"),
    billedYearly(monthlyPrice(SOLO_YEAR_PRICE_ID, "solo_year", "20000")),
    billedYearly(trialPrice(SOLO_YEAR_TRIAL_PRICE_ID, "solo_year_trial", "20000")),
    billedYearly(monthlyPrice(TEAM_YEAR_PRICE_ID, "team_year", "99000")),
    billedYearly(trialPrice(TEAM_YEAR_TRIAL_PRICE_ID, "team_year_trial", "99000")),
    billedYearly(monthlyPrice(BUSINESS_YEAR_PRICE_ID, "business_year", "249000")),
    billedYearly(trialPrice(BUSINESS_YEAR_TRIAL_PRICE_ID, "business_year_trial", "249000")),
    {
      ...trialPrice(LEGACY_STARTER_PRICE_ID, "starter_monthly", "9900"),
      trialPeriod: { interval: "day", frequency: 14, requiresPaymentMethod: true },
      quantity: { minimum: 1, maximum: 100 },
    },
  ];
}

function listPrices(): AsyncIterable<CatalogPrice> {
  return {
    async *[Symbol.asyncIterator]() {
      for (const price of catalogPrices()) {
        yield price;
      }
    },
  };
}

const priceQueries: unknown[] = [];

const BUYER_CUSTOMER_ID = "ctm_buyer";

interface PaddleSubscriptionPayload {
  id?: string;
  customerId?: string;
  status?: string;
  priceId?: string;
  scheduledChange?: { action: string; effectiveAt: string; resumeAt: string | null } | null;
}

function paddleSubscription(payload: PaddleSubscriptionPayload = {}) {
  return {
    id: payload.id ?? "sub_plan_routes",
    customerId: payload.customerId ?? BUYER_CUSTOMER_ID,
    status: payload.status ?? "active",
    items: [{ quantity: 1, price: { id: payload.priceId ?? TEAM_PRICE_ID } }],
    currentBillingPeriod: {
      startsAt: PERIOD_START.toISOString(),
      endsAt: PERIOD_END.toISOString(),
    },
    scheduledChange: payload.scheduledChange ?? null,
  };
}

function paddleRequestError(code: string, detail: string) {
  return new PaddleApiError(
    {
      type: "request_error",
      code,
      detail,
      documentation_url: `https://developer.paddle.com/errors/subscriptions/${code}`,
    },
    null,
  );
}

interface SubscriptionRowOverrides {
  plan?: TeamPlanKey;
  billingInterval?: BillingInterval;
  status?: "trialing" | "active" | "past_due" | "paused" | "canceled";
  pendingPlan?: TeamPlanKey | null;
  pendingBillingInterval?: BillingInterval | null;
  pendingCancel?: boolean;
  pendingEffectiveAt?: Date | null;
}

async function seedSubscription(
  overrides: SubscriptionRowOverrides = {},
): Promise<TeamSubscription> {
  await prisma.teamSubscription.deleteMany({ where: { teamId } });

  return repositories.teamSubscription.create({
    teamId,
    plan: overrides.plan ?? "team",
    billingInterval: overrides.billingInterval ?? "month",
    paddleSubscriptionId: "sub_plan_routes",
    status: overrides.status ?? "active",
    currentPeriodStart: PERIOD_START,
    currentPeriodEnd: PERIOD_END,
    pendingPlan: overrides.pendingPlan ?? null,
    pendingBillingInterval: overrides.pendingBillingInterval ?? null,
    pendingCancel: overrides.pendingCancel ?? false,
    pendingEffectiveAt: overrides.pendingEffectiveAt ?? null,
  });
}

async function setOwnerTrialUsedAt(trialUsedAt: Date | null): Promise<void> {
  await prisma.user.update({ where: { id: ownerId }, data: { trialUsedAt } });
}

async function readSubscription(): Promise<TeamSubscription | null> {
  return repositories.teamSubscription.findByTeamId(teamId);
}

interface TeamShape {
  members: number;
}

async function withShapedTeam(shape: TeamShape, run: (id: string) => Promise<void>): Promise<void> {
  const memberIds = Array.from({ length: shape.members - 1 }, () => randomUUID());
  await prisma.user.createMany({
    data: memberIds.map((id) => ({
      id,
      email: `plan-shape-${id}@example.com`,
      name: "Shape Member",
      emailVerified: true,
    })),
  });

  const team = await prisma.team.create({
    data: {
      name: "Plan Shape Team",
      slug: `${slugPrefix}-shape-${randomUUID().slice(0, 8)}`,
      billingAddress: { create: billingAddress },
      members: {
        create: [
          { userId: ownerId, role: "owner" },
          ...memberIds.map((userId) => ({ userId, role: "member" as const })),
        ],
      },
    },
  });
  try {
    await run(team.id);
  } finally {
    await prisma.team.delete({ where: { id: team.id } });
    await prisma.user.deleteMany({ where: { id: { in: memberIds } } });
  }
}

function capRefusal(plan: SelfServeTeamPlanKey, shape: TeamShape): string | null {
  const caps = planLimits[plan];

  if (caps.members !== null && shape.members > caps.members) {
    return errors.PLAN_MEMBER_CAP_EXCEEDED;
  }

  return null;
}

function patchReq(body: Record<string, unknown>): RequestInit {
  return {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}

function postJsonReq(body: Record<string, unknown>): RequestInit {
  return {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}

const checkoutBody: TeamPlanCheckoutBody = { plan: "team", interval: "month" };
const soloCheckoutBody: TeamPlanCheckoutBody = { plan: "solo", interval: "month" };
const annualCheckoutBody: TeamPlanCheckoutBody = { plan: "team", interval: "year" };
const annualBusinessCheckoutBody: TeamPlanCheckoutBody = { plan: "business", interval: "year" };

function putReq(body: Record<string, unknown>): RequestInit {
  return {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}

async function readOnboardingPlan(): Promise<string | null> {
  const team = await prisma.team.findFirstOrThrow({
    where: { id: teamId },
    select: { onboardingPlan: true },
  });

  return team.onboardingPlan;
}

async function readOnboardingBillingInterval(): Promise<string | null> {
  const team = await prisma.team.findFirstOrThrow({
    where: { id: teamId },
    select: { onboardingBillingInterval: true },
  });

  return team.onboardingBillingInterval;
}

const checkoutReq: RequestInit = postJsonReq(checkoutBody);

const deleteReq: RequestInit = { method: "DELETE" };

const postReq: RequestInit = { method: "POST" };

const billingAddress = {
  name: "Automark Inc",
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

  const team = await prisma.team.create({
    data: {
      name: "Plan Team",
      slug: `${slugPrefix}-team`,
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
  teamId = team.id;

  const fallback = await prisma.team.create({
    data: {
      name: "Plan Fallback",
      slug: `${slugPrefix}-fallback`,
      members: { create: [{ userId: ownerId, role: "owner" }] },
    },
  });
  fallbackTeamId = fallback.id;
});

afterAll(async () => {
  const userIds = [ownerId, adminId, memberId, outsiderId];
  await prisma.teamSubscription.deleteMany({
    where: { teamId: { in: [teamId, fallbackTeamId] } },
  });
  await prisma.billingAddress.deleteMany({ where: { teamId } });
  await prisma.teamMember.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.team.deleteMany({ where: { id: { in: [teamId, fallbackTeamId] } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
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
  paddleSdk.subscriptions.get.mockResolvedValue(paddleSubscription());
  paddleSdk.subscriptions.update.mockResolvedValue(paddleSubscription());
  paddleSdk.subscriptions.cancel.mockResolvedValue(
    paddleSubscription({
      scheduledChange: {
        action: "cancel",
        effectiveAt: PERIOD_END.toISOString(),
        resumeAt: null,
      },
    }),
  );
  paddleSdk.customers.create.mockResolvedValue({ id: BUYER_CUSTOMER_ID, email: ownerEmail });
  paddleSdk.customers.get.mockResolvedValue({ id: BUYER_CUSTOMER_ID, email: ownerEmail });
  paddleSdk.addresses.create.mockResolvedValue({ id: "add_owner" });
  paddleSdk.addresses.update.mockResolvedValue({ id: "add_owner" });
  paddleSdk.transactions.create.mockResolvedValue({ id: "txn_plan_1" });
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

  await prisma.teamSubscription.deleteMany({ where: { teamId } });
  await setOwnerTrialUsedAt(null);
});

const livePrices = {
  solo: { monthly: { amount: 20, currency: "USD" }, annual: { amount: 200, currency: "USD" } },
  team: { monthly: { amount: 99, currency: "USD" }, annual: { amount: 990, currency: "USD" } },
  business: {
    monthly: { amount: 249, currency: "USD" },
    annual: { amount: 2490, currency: "USD" },
  },
};

describe("GET /api/plans (integration)", () => {
  it("serves each plan's monthly and annual prices without a session, from the Paddle product", async () => {
    const res = await app.request("/api/plans");

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as PlanCatalogResponse;
    expect(json.data.plans).toEqual([
      { plan: "solo", prices: livePrices.solo },
      { plan: "team", prices: livePrices.team },
      { plan: "business", prices: livePrices.business },
      { plan: "enterprise", prices: { monthly: null, annual: null } },
    ]);
    expect(priceQueries).toContainEqual({
      productId: [PLAN_PRODUCT_ID],
      status: ["active"],
      recurring: true,
    });
  });

  it("lets shared caches hold the matrix for the same window the catalog is held for", async () => {
    const res = await app.request("/api/plans");

    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
  });
});

describe("GET /api/teams/:teamId/subscription (integration)", () => {
  it("reports a team without a subscription as restricted, with its members and no caps or seats", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/teams/${teamId}/subscription`);

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as TeamPlanResponse;
    expect(json.data).toMatchObject({
      plan: null,
      accessState: "restricted",
      status: null,
      memberCount: ACTIVE_MEMBERS,
      limits: null,
      currentPeriodEnd: null,
      pendingChange: null,
      canManage: true,
    });
    expect(json.data).not.toHaveProperty("seats");
  });

  it("reports a Solo subscription with Solo's caps", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ plan: "solo" });

    const res = await app.request(`/api/teams/${teamId}/subscription`);

    expect(((await res.json()) as TeamPlanResponse).data).toMatchObject({
      plan: "solo",
      status: "active",
      limits: planLimits.solo,
    });
  });

  it("returns the renewal date, both cycles' prices and pending change of a subscribed team", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({
      plan: "business",
      pendingPlan: "team",
      pendingEffectiveAt: PERIOD_END,
    });

    const res = await app.request(`/api/teams/${teamId}/subscription`);

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as TeamPlanResponse;
    expect(json.data).toMatchObject({
      plan: "business",
      status: "active",
      billingInterval: "month",
      memberCount: ACTIVE_MEMBERS,
      limits: planLimits.business,
      currentPeriodEnd: PERIOD_END.toISOString(),
      pendingChange: {
        plan: "team",
        interval: null,
        cancel: false,
        effectiveAt: PERIOD_END.toISOString(),
      },
    });
    expect(json.data.pendingChange).not.toHaveProperty("seats");
    expect(json.data.prices).toEqual(livePrices);
  });

  it("reports an annual subscription's cycle and its scheduled switch to monthly billing", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({
      billingInterval: "year",
      pendingBillingInterval: "month",
      pendingEffectiveAt: PERIOD_END,
    });

    const res = await app.request(`/api/teams/${teamId}/subscription`);

    expect(((await res.json()) as TeamPlanResponse).data).toMatchObject({
      plan: "team",
      billingInterval: "year",
      pendingChange: {
        plan: null,
        interval: "month",
        cancel: false,
        effectiveAt: PERIOD_END.toISOString(),
      },
    });
  });

  it("reports no billing cycle for a team without a subscription", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/teams/${teamId}/subscription`);

    expect(((await res.json()) as TeamPlanResponse).data.billingInterval).toBeNull();
  });

  it("marks the trial available while the owner has never trialed", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/teams/${teamId}/subscription`);

    expect(((await res.json()) as TeamPlanResponse).data.trialEligible).toBe(true);
  });

  it("marks the trial used once the owner has trialed on any team", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await setOwnerTrialUsedAt(new Date("2026-05-01T00:00:00.000Z"));

    const res = await app.request(`/api/teams/${teamId}/subscription`);

    expect(((await res.json()) as TeamPlanResponse).data.trialEligible).toBe(false);
  });

  it("reads trial eligibility from the owner, not from the admin reading the plan", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));
    await seedSubscription();
    await setOwnerTrialUsedAt(new Date("2026-05-01T00:00:00.000Z"));

    const res = await app.request(`/api/teams/${teamId}/subscription`);

    expect(((await res.json()) as TeamPlanResponse).data.trialEligible).toBe(false);
  });

  it("keeps the paid plan active while Paddle is dunning a past_due subscription", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ status: "past_due" });

    const res = await app.request(`/api/teams/${teamId}/subscription`);

    expect(((await res.json()) as TeamPlanResponse).data).toMatchObject({
      plan: "team",
      status: "past_due",
    });
  });

  it("restricts the team once its subscription is canceled", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ plan: "business", status: "canceled" });

    const res = await app.request(`/api/teams/${teamId}/subscription`);

    expect(((await res.json()) as TeamPlanResponse).data).toMatchObject({
      plan: "business",
      accessState: "restricted",
      status: "canceled",
      limits: null,
    });
  });

  it("returns 402 TEAM_ACCESS_RESTRICTED to an admin while the team has no plan", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));

    const res = await app.request(`/api/teams/${teamId}/subscription`);

    expect(res.status).toBe(httpStatus.PAYMENT_REQUIRED);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.TEAM_ACCESS_RESTRICTED);
  });

  it("lets an admin read the plan read-only", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));
    await seedSubscription();

    const res = await app.request(`/api/teams/${teamId}/subscription`);

    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as TeamPlanResponse).data.canManage).toBe(false);
  });

  it("returns 403 FORBIDDEN for a plain member", async () => {
    mockGetSession.mockResolvedValue(authedSession(memberId, memberEmail));
    await seedSubscription();

    const res = await app.request(`/api/teams/${teamId}/subscription`);

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.FORBIDDEN);
  });

  it("returns 404 NOT_FOUND when the caller is not a team member", async () => {
    mockGetSession.mockResolvedValue(authedSession(outsiderId, outsiderEmail));

    const res = await app.request(`/api/teams/${teamId}/subscription`);

    expect(res.status).toBe(httpStatus.NOT_FOUND);
  });
});

describe("POST /api/teams/:teamId/subscription/checkout (integration)", () => {
  it("bills the plan's 7-day trial price at quantity 1 and persists no row", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/teams/${teamId}/subscription/checkout`, checkoutReq);

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as TeamPlanCheckoutResponse;
    expect(json.data).toEqual({ transactionId: "txn_plan_1" });
    expect(paddleSdk.transactions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        customerId: BUYER_CUSTOMER_ID,
        addressId: "add_owner",
        customData: { kind: "team_plan", teamId },
        items: [{ priceId: TEAM_TRIAL_PRICE_ID, quantity: 1 }],
      }),
    );
    expect(await readSubscription()).toBeNull();
  });

  it("bills the annual 7-day trial price for an annual checkout", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(
      `/api/teams/${teamId}/subscription/checkout`,
      postJsonReq(annualCheckoutBody),
    );

    expect(res.status).toBe(httpStatus.OK);
    expect(paddleSdk.transactions.create).toHaveBeenCalledWith(
      expect.objectContaining({ items: [{ priceId: TEAM_YEAR_TRIAL_PRICE_ID, quantity: 1 }] }),
    );
  });

  it("bills the standard price at once when the owner already used their trial", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await setOwnerTrialUsedAt(new Date("2026-05-01T00:00:00.000Z"));

    const res = await app.request(`/api/teams/${teamId}/subscription/checkout`, checkoutReq);

    expect(res.status).toBe(httpStatus.OK);
    expect(paddleSdk.transactions.create).toHaveBeenCalledWith(
      expect.objectContaining({ items: [{ priceId: TEAM_PRICE_ID, quantity: 1 }] }),
    );
  });

  it("bills the annual standard price for an owner past their trial checking out annually", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await setOwnerTrialUsedAt(new Date("2026-05-01T00:00:00.000Z"));

    const res = await app.request(
      `/api/teams/${teamId}/subscription/checkout`,
      postJsonReq(annualBusinessCheckoutBody),
    );

    expect(res.status).toBe(httpStatus.OK);
    expect(paddleSdk.transactions.create).toHaveBeenCalledWith(
      expect.objectContaining({ items: [{ priceId: BUSINESS_YEAR_PRICE_ID, quantity: 1 }] }),
    );
  });

  it("bills the standard price when the team resubscribes after a canceled trial", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ status: "canceled" });
    await setOwnerTrialUsedAt(new Date("2026-07-01T00:00:00.000Z"));

    const res = await app.request(`/api/teams/${teamId}/subscription/checkout`, checkoutReq);

    expect(res.status).toBe(httpStatus.OK);
    expect(paddleSdk.transactions.create).toHaveBeenCalledWith(
      expect.objectContaining({ items: [{ priceId: TEAM_PRICE_ID, quantity: 1 }] }),
    );
  });

  it.each([{ plan: "team" }, { plan: "team", interval: "week" }])(
    "returns 400 for the checkout body %j",
    async (body) => {
      mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

      const res = await app.request(
        `/api/teams/${teamId}/subscription/checkout`,
        postJsonReq(body),
      );

      expect(res.status).toBe(httpStatus.BAD_REQUEST);
      expect(paddleSdk.transactions.create).not.toHaveBeenCalled();
    },
  );

  it("returns 409 PLAN_MEMBER_CAP_EXCEEDED for a plan with fewer members than the team", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(
      `/api/teams/${teamId}/subscription/checkout`,
      postJsonReq(soloCheckoutBody),
    );

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.PLAN_MEMBER_CAP_EXCEEDED);
    expect(paddleSdk.transactions.create).not.toHaveBeenCalled();
  });

  it("checks out exactly the plans whose member cap the team fits", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...selfServePlanKeys),
        fc.record({
          members: fc.integer({ min: 1, max: (planLimits.business.members ?? 0) + 1 }),
        }),
        async (plan, shape) => {
          paddleSdk.transactions.create.mockClear();

          await withShapedTeam(shape, async (shapedTeamId) => {
            const res = await app.request(
              `/api/teams/${shapedTeamId}/subscription/checkout`,
              postJsonReq({ plan, interval: "month" }),
            );
            const refusal = capRefusal(plan, shape);

            if (refusal === null) {
              expect(res.status).toBe(httpStatus.OK);
              expect(paddleSdk.transactions.create).toHaveBeenCalledOnce();
            } else {
              expect(res.status).toBe(httpStatus.CONFLICT);
              expect(((await res.json()) as ErrorResponse).message).toBe(refusal);
              expect(paddleSdk.transactions.create).not.toHaveBeenCalled();
            }

            expect(await prisma.teamSubscription.count({ where: { teamId: shapedTeamId } })).toBe(
              0,
            );
          });
        },
      ),
      { numRuns: 20 },
    );
  }, 60_000);

  it("returns 409 CONFLICT when the team already has a live subscription", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription();

    const res = await app.request(`/api/teams/${teamId}/subscription/checkout`, checkoutReq);

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.CONFLICT);
    expect(paddleSdk.transactions.create).not.toHaveBeenCalled();
  });

  it("returns 400 BILLING_ADDRESS_REQUIRED when the team has no billing address", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await prisma.billingAddress.deleteMany({ where: { teamId } });

    try {
      const res = await app.request(`/api/teams/${teamId}/subscription/checkout`, checkoutReq);

      expect(res.status).toBe(httpStatus.BAD_REQUEST);
      expect(((await res.json()) as ErrorResponse).message).toBe(errors.BILLING_ADDRESS_REQUIRED);
      expect(paddleSdk.transactions.create).not.toHaveBeenCalled();
    } finally {
      await prisma.billingAddress.create({ data: { teamId, ...billingAddress } });
    }
  });

  it("returns 403 FORBIDDEN for an admin, since only the owner buys a plan", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));
    await seedSubscription();

    const res = await app.request(`/api/teams/${teamId}/subscription/checkout`, checkoutReq);

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(paddleSdk.transactions.create).not.toHaveBeenCalled();
  });
});

describe("PUT /api/teams/:teamId/subscription/onboarding-plan (integration)", () => {
  const selectBody: SelectOnboardingPlanBody = { plan: "business", interval: "month" };

  beforeEach(async () => {
    await prisma.team.update({
      where: { id: teamId },
      data: { onboardingPlan: null, onboardingBillingInterval: null },
    });
  });

  it("stores the owner's pick and reports it back without touching Paddle", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(
      `/api/teams/${teamId}/subscription/onboarding-plan`,
      putReq(selectBody),
    );

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as TeamPlanResponse;
    expect(json.data.onboardingPlan).toBe("business");
    expect(await readOnboardingPlan()).toBe("business");
    expect(paddleSdk.transactions.create).not.toHaveBeenCalled();
    expect(await readSubscription()).toBeNull();
  });

  it("stores the billing cycle picked with the plan and reports both back", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(
      `/api/teams/${teamId}/subscription/onboarding-plan`,
      putReq({ plan: "team", interval: "year" } satisfies SelectOnboardingPlanBody),
    );

    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as TeamPlanResponse).data).toMatchObject({
      onboardingPlan: "team",
      onboardingBillingInterval: "year",
    });
    expect(await readOnboardingBillingInterval()).toBe("year");
  });

  it("returns 400 and stores nothing when the billing cycle is missing", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(
      `/api/teams/${teamId}/subscription/onboarding-plan`,
      putReq({ plan: "team" }),
    );

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(await readOnboardingPlan()).toBeNull();
    expect(await readOnboardingBillingInterval()).toBeNull();
  });

  it("returns 403 FORBIDDEN for an admin, since only the owner picks the plan", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));
    await seedSubscription();

    const res = await app.request(
      `/api/teams/${teamId}/subscription/onboarding-plan`,
      putReq(selectBody),
    );

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(await readOnboardingPlan()).toBeNull();
  });

  it("returns 409 CONFLICT once the team has a subscription, since Paddle owns the plan", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription();

    const res = await app.request(
      `/api/teams/${teamId}/subscription/onboarding-plan`,
      putReq(selectBody),
    );

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.CONFLICT);
    expect(await readOnboardingPlan()).toBeNull();
  });

  it("stops reporting the pick once a subscription exists, so resume never reads a stale plan", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await prisma.team.update({
      where: { id: teamId },
      data: { onboardingPlan: "solo", onboardingBillingInterval: "year" },
    });
    await seedSubscription();

    const res = await app.request(`/api/teams/${teamId}/subscription`);

    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as TeamPlanResponse).data).toMatchObject({
      onboardingPlan: null,
      onboardingBillingInterval: null,
    });
  });
});

describe("PATCH /api/teams/:teamId/subscription/plan (integration)", () => {
  it("applies an upgrade immediately to the standard price at quantity 1, prorated", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ plan: "team" });

    const res = await app.request(
      `/api/teams/${teamId}/subscription/plan`,
      patchReq({ plan: "business" }),
    );

    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as TeamPlanResponse).data).toMatchObject({
      plan: "business",
      pendingChange: null,
    });
    expect(paddleSdk.subscriptions.update).toHaveBeenCalledWith("sub_plan_routes", {
      items: [{ priceId: BUSINESS_PRICE_ID, quantity: 1 }],
      prorationBillingMode: "prorated_immediately",
    });
    expect(await readSubscription()).toMatchObject({ plan: "business" });
  });

  it("switches a trial at once to the target's trial price without billing", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ plan: "team", status: "trialing" });

    const res = await app.request(
      `/api/teams/${teamId}/subscription/plan`,
      patchReq({ plan: "business" }),
    );

    expect(res.status).toBe(httpStatus.OK);
    expect(paddleSdk.subscriptions.update).toHaveBeenCalledWith("sub_plan_routes", {
      items: [{ priceId: BUSINESS_TRIAL_PRICE_ID, quantity: 1 }],
      prorationBillingMode: "do_not_bill",
    });
    expect(await readSubscription()).toMatchObject({ plan: "business", status: "trialing" });
  });

  it("schedules a downgrade the team fits for the period end and keeps the plan until then", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ plan: "business" });

    const res = await app.request(
      `/api/teams/${teamId}/subscription/plan`,
      patchReq({ plan: "team" }),
    );

    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as TeamPlanResponse).data).toMatchObject({
      plan: "business",
      pendingChange: {
        plan: "team",
        cancel: false,
        effectiveAt: PERIOD_END.toISOString(),
      },
    });
    expect(paddleSdk.subscriptions.update).not.toHaveBeenCalled();
    expect(await readSubscription()).toMatchObject({ plan: "business", pendingPlan: "team" });
  });

  it("returns 409 PLAN_MEMBER_CAP_EXCEEDED for a downgrade below the team's members", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ plan: "business" });

    const res = await app.request(
      `/api/teams/${teamId}/subscription/plan`,
      patchReq({ plan: "solo" }),
    );

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.PLAN_MEMBER_CAP_EXCEEDED);
    expect(await readSubscription()).toMatchObject({
      plan: "business",
      pendingPlan: null,
      pendingEffectiveAt: null,
    });
  });

  it("refuses a trial-time switch to a plan the team's members outgrow", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ plan: "team", status: "trialing" });

    const res = await app.request(
      `/api/teams/${teamId}/subscription/plan`,
      patchReq({ plan: "solo" }),
    );

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.PLAN_MEMBER_CAP_EXCEEDED);
    expect(paddleSdk.subscriptions.update).not.toHaveBeenCalled();
  });

  it("holds a trial downgrade's caps from before Paddle hears of it, and undoes it when members joined in between", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ plan: "business", status: "trialing" });
    const joinerIds = Array.from(
      { length: (planLimits.team.members ?? 0) + 1 - ACTIVE_MEMBERS },
      () => randomUUID(),
    );
    const plansDuringPaddle: (TeamPlanKey | undefined)[] = [];

    paddleSdk.subscriptions.update.mockImplementationOnce(async () => {
      plansDuringPaddle.push((await readSubscription())?.plan);
      await prisma.user.createMany({
        data: joinerIds.map((id) => ({
          id,
          email: `plan-joiner-${id}@example.com`,
          name: "Joiner",
        })),
      });
      await prisma.teamMember.createMany({
        data: joinerIds.map((userId) => ({ teamId, userId, role: "member" as const })),
      });

      return paddleSubscription({ status: "trialing", priceId: TEAM_TRIAL_PRICE_ID });
    });
    paddleSdk.subscriptions.update.mockResolvedValueOnce(
      paddleSubscription({ status: "trialing", priceId: BUSINESS_TRIAL_PRICE_ID }),
    );

    try {
      const res = await app.request(
        `/api/teams/${teamId}/subscription/plan`,
        patchReq({ plan: "team" }),
      );

      expect(res.status).toBe(httpStatus.CONFLICT);
      expect(((await res.json()) as ErrorResponse).message).toBe(errors.PLAN_MEMBER_CAP_EXCEEDED);
      expect(plansDuringPaddle).toEqual(["team"]);
      expect(paddleSdk.subscriptions.update).toHaveBeenLastCalledWith("sub_plan_routes", {
        items: [{ priceId: BUSINESS_TRIAL_PRICE_ID, quantity: 1 }],
        prorationBillingMode: "do_not_bill",
      });
      expect(await readSubscription()).toMatchObject({ plan: "business", status: "trialing" });
    } finally {
      await prisma.teamMember.deleteMany({ where: { userId: { in: joinerIds } } });
      await prisma.user.deleteMany({ where: { id: { in: joinerIds } } });
    }
  });

  it("returns 409 PENDING_CHANGE_SCHEDULED while another change is already scheduled", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ pendingPlan: "solo", pendingEffectiveAt: PERIOD_END });

    const res = await app.request(
      `/api/teams/${teamId}/subscription/plan`,
      patchReq({ plan: "business" }),
    );

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.PENDING_CHANGE_SCHEDULED);
    expect(paddleSdk.subscriptions.update).not.toHaveBeenCalled();
    expect(await readSubscription()).toMatchObject({ plan: "team", pendingPlan: "solo" });
  });

  it("returns 404 NOT_FOUND when the team has no subscription to change", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(
      `/api/teams/${teamId}/subscription/plan`,
      patchReq({ plan: "business" }),
    );

    expect(res.status).toBe(httpStatus.NOT_FOUND);
  });

  it("returns 403 FORBIDDEN for an admin", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));
    await seedSubscription();

    const res = await app.request(
      `/api/teams/${teamId}/subscription/plan`,
      patchReq({ plan: "business" }),
    );

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(paddleSdk.subscriptions.update).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/teams/:teamId/subscription/plan on an annual subscription (integration)", () => {
  it("applies an upgrade at once to the target's annual standard price, prorated", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ plan: "team", billingInterval: "year" });

    const res = await app.request(
      `/api/teams/${teamId}/subscription/plan`,
      patchReq({ plan: "business" }),
    );

    expect(res.status).toBe(httpStatus.OK);
    expect(paddleSdk.subscriptions.update).toHaveBeenCalledWith("sub_plan_routes", {
      items: [{ priceId: BUSINESS_YEAR_PRICE_ID, quantity: 1 }],
      prorationBillingMode: "prorated_immediately",
    });
    expect(await readSubscription()).toMatchObject({ plan: "business", billingInterval: "year" });
  });

  it("schedules a downgrade without switching the billing cycle", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ plan: "business", billingInterval: "year" });

    const res = await app.request(
      `/api/teams/${teamId}/subscription/plan`,
      patchReq({ plan: "team" }),
    );

    expect(res.status).toBe(httpStatus.OK);
    expect(paddleSdk.subscriptions.update).not.toHaveBeenCalled();
    expect(await readSubscription()).toMatchObject({
      plan: "business",
      billingInterval: "year",
      pendingPlan: "team",
      pendingBillingInterval: null,
      pendingEffectiveAt: PERIOD_END,
    });
  });
});

describe("PATCH /api/teams/:teamId/subscription/interval (integration)", () => {
  const toAnnualBody: ChangeTeamBillingIntervalBody = { interval: "year" };
  const toMonthlyBody: ChangeTeamBillingIntervalBody = { interval: "month" };

  it("switches a monthly trial to the annual trial price at once without billing", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ status: "trialing" });

    const res = await app.request(
      `/api/teams/${teamId}/subscription/interval`,
      patchReq(toAnnualBody),
    );

    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as TeamPlanResponse).data).toMatchObject({
      plan: "team",
      billingInterval: "year",
      status: "trialing",
      pendingChange: null,
    });
    expect(paddleSdk.subscriptions.update).toHaveBeenCalledWith("sub_plan_routes", {
      items: [{ priceId: TEAM_YEAR_TRIAL_PRICE_ID, quantity: 1 }],
      prorationBillingMode: "do_not_bill",
    });
    expect(await readSubscription()).toMatchObject({ plan: "team", billingInterval: "year" });
  });

  it("switches an annual trial back to the monthly trial price at once without billing", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ status: "trialing", billingInterval: "year" });

    const res = await app.request(
      `/api/teams/${teamId}/subscription/interval`,
      patchReq(toMonthlyBody),
    );

    expect(res.status).toBe(httpStatus.OK);
    expect(paddleSdk.subscriptions.update).toHaveBeenCalledWith("sub_plan_routes", {
      items: [{ priceId: TEAM_TRIAL_PRICE_ID, quantity: 1 }],
      prorationBillingMode: "do_not_bill",
    });
    expect(await readSubscription()).toMatchObject({
      billingInterval: "month",
      pendingBillingInterval: null,
      pendingEffectiveAt: null,
    });
  });

  it("moves an active monthly subscription to the annual standard price at once, prorated", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ plan: "business" });

    const res = await app.request(
      `/api/teams/${teamId}/subscription/interval`,
      patchReq(toAnnualBody),
    );

    expect(res.status).toBe(httpStatus.OK);
    expect(paddleSdk.subscriptions.update).toHaveBeenCalledWith("sub_plan_routes", {
      items: [{ priceId: BUSINESS_YEAR_PRICE_ID, quantity: 1 }],
      prorationBillingMode: "prorated_immediately",
    });
    expect(await readSubscription()).toMatchObject({ plan: "business", billingInterval: "year" });
  });

  it("schedules an active annual subscription's switch to monthly for the end of the paid year", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ billingInterval: "year" });

    const res = await app.request(
      `/api/teams/${teamId}/subscription/interval`,
      patchReq(toMonthlyBody),
    );

    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as TeamPlanResponse).data).toMatchObject({
      billingInterval: "year",
      pendingChange: {
        plan: null,
        interval: "month",
        cancel: false,
        effectiveAt: PERIOD_END.toISOString(),
      },
    });
    expect(paddleSdk.subscriptions.update).not.toHaveBeenCalled();
    expect(await readSubscription()).toMatchObject({
      plan: "team",
      billingInterval: "year",
      pendingPlan: null,
      pendingBillingInterval: "month",
      pendingCancel: false,
      pendingEffectiveAt: PERIOD_END,
    });
  });

  it.each([
    { billingInterval: "month", interval: "month" },
    { billingInterval: "year", interval: "year" },
  ] as const)(
    "returns 409 CONFLICT for a $interval switch on a subscription already billed that way",
    async ({ billingInterval, interval }) => {
      mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
      await seedSubscription({ billingInterval });

      const res = await app.request(
        `/api/teams/${teamId}/subscription/interval`,
        patchReq({ interval } satisfies ChangeTeamBillingIntervalBody),
      );

      expect(res.status).toBe(httpStatus.CONFLICT);
      expect(((await res.json()) as ErrorResponse).message).toBe(errors.CONFLICT);
      expect(paddleSdk.subscriptions.update).not.toHaveBeenCalled();
    },
  );

  it("returns 409 PENDING_CHANGE_SCHEDULED while a downgrade is scheduled", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({
      plan: "business",
      pendingPlan: "team",
      pendingEffectiveAt: PERIOD_END,
    });

    const res = await app.request(
      `/api/teams/${teamId}/subscription/interval`,
      patchReq(toAnnualBody),
    );

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.PENDING_CHANGE_SCHEDULED);
    expect(paddleSdk.subscriptions.update).not.toHaveBeenCalled();
    expect(await readSubscription()).toMatchObject({
      billingInterval: "month",
      pendingPlan: "team",
    });
  });

  it("blocks a plan change while a switch to monthly billing is scheduled", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({
      billingInterval: "year",
      pendingBillingInterval: "month",
      pendingEffectiveAt: PERIOD_END,
    });

    const res = await app.request(
      `/api/teams/${teamId}/subscription/plan`,
      patchReq({ plan: "business" }),
    );

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.PENDING_CHANGE_SCHEDULED);
    expect(paddleSdk.subscriptions.update).not.toHaveBeenCalled();
  });

  it("returns 409 CONFLICT for a canceled subscription", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ status: "canceled" });

    const res = await app.request(
      `/api/teams/${teamId}/subscription/interval`,
      patchReq(toAnnualBody),
    );

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(paddleSdk.subscriptions.update).not.toHaveBeenCalled();
  });

  it("returns 400 for a billing cycle Paddle does not sell", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription();

    const res = await app.request(
      `/api/teams/${teamId}/subscription/interval`,
      patchReq({ interval: "week" }),
    );

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(paddleSdk.subscriptions.update).not.toHaveBeenCalled();
  });

  it("returns 404 NOT_FOUND when the team has no subscription to switch", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(
      `/api/teams/${teamId}/subscription/interval`,
      patchReq(toAnnualBody),
    );

    expect(res.status).toBe(httpStatus.NOT_FOUND);
  });

  it("returns 403 FORBIDDEN for an admin", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));
    await seedSubscription();

    const res = await app.request(
      `/api/teams/${teamId}/subscription/interval`,
      patchReq(toAnnualBody),
    );

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(paddleSdk.subscriptions.update).not.toHaveBeenCalled();
    expect(await readSubscription()).toMatchObject({ billingInterval: "month" });
  });
});

describe("PATCH /api/teams/:teamId/subscription/{plan,interval} when Paddle rejects the change (integration)", () => {
  const chargingChanges = [
    { route: "plan", body: { plan: "business" } satisfies ChangeTeamPlanBody },
    { route: "interval", body: { interval: "year" } satisfies ChangeTeamBillingIntervalBody },
  ] as const;

  it.each(chargingChanges)(
    "returns 402 PAYMENT_DECLINED for a declined $route charge, leaving the row as it was and reporting nothing",
    async ({ route, body }) => {
      mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
      const before = await seedSubscription({ plan: "team", billingInterval: "month" });
      paddleSdk.subscriptions.update.mockRejectedValueOnce(
        paddleRequestError("subscription_payment_declined", "Payment declined."),
      );

      const res = await app.request(`/api/teams/${teamId}/subscription/${route}`, patchReq(body));

      expect(res.status).toBe(httpStatus.PAYMENT_REQUIRED);
      expect(((await res.json()) as ErrorResponse).message).toBe(errors.PAYMENT_DECLINED);
      expect(paddleSdk.subscriptions.update).toHaveBeenCalledWith(
        "sub_plan_routes",
        expect.objectContaining({ prorationBillingMode: "prorated_immediately" }),
      );
      expect(mockReportError).not.toHaveBeenCalled();
      expect(await readSubscription()).toEqual(before);
    },
  );

  it.each(chargingChanges)(
    "still returns a reported 502 PAYMENT_PROVIDER_UNAVAILABLE when Paddle fails the $route change otherwise",
    async ({ route, body }) => {
      mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
      const before = await seedSubscription({ plan: "team", billingInterval: "month" });
      paddleSdk.subscriptions.update.mockRejectedValueOnce(
        paddleRequestError("subscription_locked_pending_changes", "Subscription is locked."),
      );

      const res = await app.request(`/api/teams/${teamId}/subscription/${route}`, patchReq(body));

      expect(res.status).toBe(httpStatus.BAD_GATEWAY);
      expect(((await res.json()) as ErrorResponse).message).toBe(
        errors.PAYMENT_PROVIDER_UNAVAILABLE,
      );
      expect(mockReportError).toHaveBeenCalledWith(
        expect.objectContaining({ name: "PaddleProviderError", kind: "failed" }),
        expect.objectContaining({ extra: { phase: "team_plan_change_paddle", kind: "failed" } }),
      );
      expect(await readSubscription()).toEqual(before);
    },
  );
});

describe("DELETE /api/teams/:teamId/subscription (integration)", () => {
  it("schedules Paddle's cancel for the next period and mirrors its effective date", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription();

    const res = await app.request(`/api/teams/${teamId}/subscription`, deleteReq);

    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as TeamPlanResponse).data).toMatchObject({
      plan: "team",
      pendingChange: { cancel: true, effectiveAt: PERIOD_END.toISOString() },
    });
    expect(paddleSdk.subscriptions.cancel).toHaveBeenCalledWith("sub_plan_routes", {
      effectiveFrom: "next_billing_period",
    });
    expect(await readSubscription()).toMatchObject({
      status: "active",
      pendingCancel: true,
      pendingEffectiveAt: PERIOD_END,
    });
  });

  it("returns 409 PENDING_CHANGE_SCHEDULED when a cancellation is already scheduled", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ pendingCancel: true, pendingEffectiveAt: PERIOD_END });

    const res = await app.request(`/api/teams/${teamId}/subscription`, deleteReq);

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.PENDING_CHANGE_SCHEDULED);
    expect(paddleSdk.subscriptions.cancel).not.toHaveBeenCalled();
  });

  it("returns 403 FORBIDDEN for an admin", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));
    await seedSubscription();

    const res = await app.request(`/api/teams/${teamId}/subscription`, deleteReq);

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(paddleSdk.subscriptions.cancel).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/teams/:teamId/subscription/pending (integration)", () => {
  it("removes the scheduled cancel in Paddle and empties the pending slot", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ pendingCancel: true, pendingEffectiveAt: PERIOD_END });

    const res = await app.request(`/api/teams/${teamId}/subscription/pending`, deleteReq);

    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as TeamPlanResponse).data.pendingChange).toBeNull();
    expect(paddleSdk.subscriptions.update).toHaveBeenCalledWith("sub_plan_routes", {
      scheduledChange: null,
    });
    expect(await readSubscription()).toMatchObject({
      pendingCancel: false,
      pendingEffectiveAt: null,
    });
  });

  it("clears an app-side pending downgrade, which Paddle never knew about", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({
      plan: "business",
      pendingPlan: "team",
      pendingEffectiveAt: PERIOD_END,
    });

    const res = await app.request(`/api/teams/${teamId}/subscription/pending`, deleteReq);

    expect(res.status).toBe(httpStatus.OK);
    expect(paddleSdk.subscriptions.update).not.toHaveBeenCalled();
    expect(await readSubscription()).toMatchObject({
      plan: "business",
      pendingPlan: null,
      pendingEffectiveAt: null,
    });
  });

  it("clears a scheduled switch to monthly billing, keeping the annual cycle", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({
      billingInterval: "year",
      pendingBillingInterval: "month",
      pendingEffectiveAt: PERIOD_END,
    });

    const res = await app.request(`/api/teams/${teamId}/subscription/pending`, deleteReq);

    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as TeamPlanResponse).data).toMatchObject({
      billingInterval: "year",
      pendingChange: null,
    });
    expect(paddleSdk.subscriptions.update).not.toHaveBeenCalled();
    expect(await readSubscription()).toMatchObject({
      billingInterval: "year",
      pendingBillingInterval: null,
      pendingEffectiveAt: null,
    });
  });

  it("unblocks the other mutations once the pending change is cleared", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ plan: "team", pendingPlan: "solo", pendingEffectiveAt: PERIOD_END });

    const blocked = await app.request(
      `/api/teams/${teamId}/subscription/plan`,
      patchReq({ plan: "business" }),
    );
    expect(blocked.status).toBe(httpStatus.CONFLICT);

    const cleared = await app.request(`/api/teams/${teamId}/subscription/pending`, deleteReq);
    expect(cleared.status).toBe(httpStatus.OK);

    const retried = await app.request(
      `/api/teams/${teamId}/subscription/plan`,
      patchReq({ plan: "business" }),
    );

    expect(retried.status).toBe(httpStatus.OK);
    expect(await readSubscription()).toMatchObject({
      plan: "business",
      pendingEffectiveAt: null,
    });
  });

  it("returns 409 CONFLICT when nothing is pending", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription();

    const res = await app.request(`/api/teams/${teamId}/subscription/pending`, deleteReq);

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.CONFLICT);
  });

  it("returns 403 FORBIDDEN for an admin", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));
    await seedSubscription({ pendingCancel: true, pendingEffectiveAt: PERIOD_END });

    const res = await app.request(`/api/teams/${teamId}/subscription/pending`, deleteReq);

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(paddleSdk.subscriptions.update).not.toHaveBeenCalled();
  });
});

describe("POST /api/teams/:teamId/subscription/payment-method (integration)", () => {
  it("links to the card behind the subscription for the customer being charged", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription();

    const res = await app.request(`/api/teams/${teamId}/subscription/payment-method`, postReq);

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as TeamPaymentMethodLinkResponse;
    expect(json.data.url).toBe("https://portal.example/sub/card");
    expect(paddleSdk.subscriptions.get).toHaveBeenCalledWith("sub_plan_routes");
    expect(paddleSdk.customerPortalSessions.create).toHaveBeenCalledWith(BUYER_CUSTOMER_ID, [
      "sub_plan_routes",
    ]);
  });

  it("returns 404 for an owner who is not the Paddle customer being charged", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription();
    paddleSdk.subscriptions.get.mockResolvedValue(
      paddleSubscription({ customerId: "ctm_someone_else" }),
    );

    const res = await app.request(`/api/teams/${teamId}/subscription/payment-method`, postReq);

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(paddleSdk.customerPortalSessions.create).not.toHaveBeenCalled();
  });

  it("still links the card while a cancellation is scheduled", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ pendingCancel: true, pendingEffectiveAt: PERIOD_END });

    const res = await app.request(`/api/teams/${teamId}/subscription/payment-method`, postReq);

    expect(res.status).toBe(httpStatus.OK);
  });

  it("returns 409 CONFLICT while the subscription is paused, since a new card cannot resume it", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await seedSubscription({ status: "paused" });

    const res = await app.request(`/api/teams/${teamId}/subscription/payment-method`, postReq);

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.CONFLICT);
    expect(paddleSdk.customerPortalSessions.create).not.toHaveBeenCalled();
  });

  it("returns 404 NOT_FOUND for a team without a subscription-backed payment method", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/teams/${teamId}/subscription/payment-method`, postReq);

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(paddleSdk.customerPortalSessions.create).not.toHaveBeenCalled();
  });

  it("returns 403 FORBIDDEN for an admin, since a payment instrument is not an admin surface", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));
    await seedSubscription();

    const res = await app.request(`/api/teams/${teamId}/subscription/payment-method`, postReq);

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(paddleSdk.customerPortalSessions.create).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/teams/:teamId with a subscription (integration)", () => {
  it("ends the Paddle subscription immediately and marks the row canceled", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    const doomed = await prisma.team.create({
      data: {
        name: "Plan Doomed",
        slug: `${slugPrefix}-doomed`,
        members: { create: [{ userId: ownerId, role: "owner" }] },
        subscription: {
          create: {
            plan: "business",
            paddleSubscriptionId: "sub_plan_doomed",
            status: "active",
            currentPeriodStart: PERIOD_START,
            currentPeriodEnd: PERIOD_END,
          },
        },
      },
    });

    try {
      const res = await app.request(`/api/teams/${doomed.id}`, deleteReq);

      expect(res.status).toBe(httpStatus.OK);
      expect(((await res.json()) as SuccessResponse).success).toBe(true);
      expect(paddleSdk.subscriptions.cancel).toHaveBeenCalledWith("sub_plan_doomed", {
        effectiveFrom: "immediately",
      });
      expect(
        await prisma.teamSubscription.findFirst({ where: { teamId: doomed.id } }),
      ).toMatchObject({ status: "canceled", pendingCancel: false, pendingEffectiveAt: null });
    } finally {
      await prisma.teamSubscription.deleteMany({ where: { teamId: doomed.id } });
      await prisma.teamMember.deleteMany({ where: { teamId: doomed.id } });
      await prisma.team.deleteMany({ where: { id: doomed.id } });
    }
  });
});
