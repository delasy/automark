import type { TeamSubscription } from "@automark/db";
import { errors, httpStatus } from "@automark/shared/constants";
import type { ErrorResponse } from "@automark/shared/dtos";
import type {
  ChangeTeamBillingIntervalBody,
  ChangeTeamPlanBody,
} from "@automark/shared/validators";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { mockReportError, productId } = vi.hoisted(() => {
  const id = "pro_declined_charge";
  process.env.PADDLE_TEAM_PLAN_PRODUCT_ID = id;
  return { mockReportError: vi.fn(), productId: id };
});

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

const { app } = await import("../../src/app.js");
const { prisma, repositories } = await import("@automark/db");

const PADDLE_API_HOSTS: ReadonlySet<string> = new Set(["api.paddle.com", "sandbox-api.paddle.com"]);
const SUBSCRIPTION_ID = `sub_declined_${randomUUID().slice(0, 8)}`;
const TEAM_PRICE_ID = "pri_declined_team";
const BUSINESS_PRICE_ID = "pri_declined_business";
const TEAM_YEAR_PRICE_ID = "pri_declined_team_year";
const PERIOD_START = new Date("2026-07-01T00:00:00.000Z");
const PERIOD_END = new Date("2026-08-01T00:00:00.000Z");
const PRICE_TIME = "2026-01-01T00:00:00.000000Z";

interface PaddleApiRequest {
  method: string;
  path: string;
  body: unknown;
}

interface PaddleErrorReply {
  status: number;
  type: string;
  code: string;
  detail: string;
}

interface CatalogEntry {
  id: string;
  lookupKey: string;
  amount: string;
  interval: "month" | "year";
}

const CATALOG: readonly CatalogEntry[] = [
  { id: TEAM_PRICE_ID, lookupKey: "team_month", amount: "9900", interval: "month" },
  { id: BUSINESS_PRICE_ID, lookupKey: "business_month", amount: "24900", interval: "month" },
  { id: TEAM_YEAR_PRICE_ID, lookupKey: "team_year", amount: "99000", interval: "year" },
];

const paddleRequests: PaddleApiRequest[] = [];
let subscriptionUpdateReply: PaddleErrorReply;

const ownerId = randomUUID();
const ownerEmail = `declined-owner-${randomUUID()}@example.com`;
let teamId: string;

function wirePrice(entry: CatalogEntry): object {
  return {
    id: entry.id,
    product_id: productId,
    description: entry.lookupKey,
    type: "standard",
    name: entry.lookupKey,
    billing_cycle: { interval: entry.interval, frequency: 1 },
    trial_period: null,
    tax_mode: "account_setting",
    unit_price: { amount: entry.amount, currency_code: "USD" },
    unit_price_overrides: [],
    quantity: { minimum: 1, maximum: 1 },
    status: "active",
    custom_data: { lookup_key: entry.lookupKey },
    import_meta: null,
    created_at: PRICE_TIME,
    updated_at: PRICE_TIME,
  };
}

function listPrices(search: URLSearchParams): Response {
  const matches = search.get("product_id") === productId && search.get("status") === "active";
  const prices = matches ? CATALOG.map(wirePrice) : [];

  return Response.json({
    data: prices,
    meta: {
      request_id: randomUUID(),
      pagination: { per_page: 50, next: "", has_more: false, estimated_total: prices.length },
    },
  });
}

function paddleError(reply: PaddleErrorReply): Response {
  return Response.json(
    {
      error: {
        type: reply.type,
        code: reply.code,
        detail: reply.detail,
        documentation_url: `https://developer.paddle.com/errors/subscriptions/${reply.code}`,
      },
      meta: { request_id: randomUUID() },
    },
    { status: reply.status },
  );
}

async function paddleApi(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const text = await request.text();
  paddleRequests.push({
    method: request.method,
    path: url.pathname,
    body: text === "" ? null : (JSON.parse(text) as unknown),
  });

  if (request.method === "GET" && url.pathname === "/prices") {
    return listPrices(url.searchParams);
  }

  if (request.method === "PATCH" && url.pathname === `/subscriptions/${SUBSCRIPTION_ID}`) {
    return paddleError(subscriptionUpdateReply);
  }

  throw new Error(`No Paddle API fake for ${request.method} ${url.pathname}`);
}

async function seedTeamMonthly(): Promise<TeamSubscription> {
  await prisma.teamSubscription.deleteMany({ where: { teamId } });

  return repositories.teamSubscription.create({
    teamId,
    plan: "team",
    billingInterval: "month",
    paddleSubscriptionId: SUBSCRIPTION_ID,
    status: "active",
    currentPeriodStart: PERIOD_START,
    currentPeriodEnd: PERIOD_END,
    pendingPlan: null,
    pendingBillingInterval: null,
    pendingCancel: false,
    pendingEffectiveAt: null,
  });
}

function patchJson(body: ChangeTeamPlanBody | ChangeTeamBillingIntervalBody): RequestInit {
  return {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}

const chargingChanges = [
  {
    route: "plan",
    body: { plan: "business" } satisfies ChangeTeamPlanBody,
    priceId: BUSINESS_PRICE_ID,
  },
  {
    route: "interval",
    body: { interval: "year" } satisfies ChangeTeamBillingIntervalBody,
    priceId: TEAM_YEAR_PRICE_ID,
  },
] as const;

beforeAll(async () => {
  const realFetch = globalThis.fetch;
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (input, init) => {
      const request = new Request(input, init);
      return PADDLE_API_HOSTS.has(new URL(request.url).hostname)
        ? paddleApi(request)
        : realFetch(input, init);
    }),
  );

  await prisma.user.create({
    data: { id: ownerId, email: ownerEmail, name: "Owner", emailVerified: true },
  });
  const team = await prisma.team.create({
    data: {
      name: "Declined Charge Team",
      slug: `declined-${randomUUID().slice(0, 8)}`,
      members: { create: [{ userId: ownerId, role: "owner" }] },
    },
  });
  teamId = team.id;
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await prisma.teamSubscription.deleteMany({ where: { teamId } });
  await prisma.teamMember.deleteMany({ where: { teamId } });
  await prisma.team.deleteMany({ where: { id: teamId } });
  await prisma.user.deleteMany({ where: { id: ownerId } });
  await prisma.$disconnect();
});

beforeEach(() => {
  paddleRequests.length = 0;
  mockReportError.mockClear();
  mockGetSession.mockResolvedValue({
    user: {
      id: ownerId,
      email: ownerEmail,
      name: "Declined Owner",
      emailVerified: true,
      createdAt: new Date("2026-04-01T00:00:00.000Z"),
      updatedAt: new Date("2026-04-01T00:00:00.000Z"),
      image: null,
    },
    session: { id: "s_1", userId: ownerId, expiresAt: new Date("2099-01-01T00:00:00.000Z") },
  });
});

describe("PATCH /api/teams/:teamId/subscription/{plan,interval} against Paddle's API (integration)", () => {
  it.each(chargingChanges)(
    "answers 402 PAYMENT_DECLINED when Paddle declines the card for the $route charge, and changes nothing",
    async ({ route, body, priceId }) => {
      const before = await seedTeamMonthly();
      subscriptionUpdateReply = {
        status: httpStatus.BAD_REQUEST,
        type: "request_error",
        code: "subscription_payment_declined",
        detail: "The payment method on file was declined.",
      };

      const res = await app.request(`/api/teams/${teamId}/subscription/${route}`, patchJson(body));

      expect(res.status).toBe(httpStatus.PAYMENT_REQUIRED);
      expect(((await res.json()) as ErrorResponse).message).toBe(errors.PAYMENT_DECLINED);
      expect(paddleRequests.filter(({ method }) => method === "PATCH")).toEqual([
        {
          method: "PATCH",
          path: `/subscriptions/${SUBSCRIPTION_ID}`,
          body: {
            items: [{ price_id: priceId, quantity: 1 }],
            proration_billing_mode: "prorated_immediately",
          },
        },
      ]);
      expect(mockReportError).not.toHaveBeenCalled();
      expect(await repositories.teamSubscription.findByTeamId(teamId)).toEqual(before);
    },
  );

  it.each(chargingChanges)(
    "still answers a reported 502 when Paddle rejects the $route change for another reason",
    async ({ route, body }) => {
      const before = await seedTeamMonthly();
      subscriptionUpdateReply = {
        status: httpStatus.CONFLICT,
        type: "request_error",
        code: "subscription_locked_pending_changes",
        detail: "The subscription has pending changes.",
      };

      const res = await app.request(`/api/teams/${teamId}/subscription/${route}`, patchJson(body));

      expect(res.status).toBe(httpStatus.BAD_GATEWAY);
      expect(((await res.json()) as ErrorResponse).message).toBe(
        errors.PAYMENT_PROVIDER_UNAVAILABLE,
      );
      expect(mockReportError).toHaveBeenCalledWith(
        expect.objectContaining({ name: "PaddleProviderError", kind: "failed" }),
        { extra: { phase: "team_plan_change_paddle", kind: "failed" } },
      );
      expect(await repositories.teamSubscription.findByTeamId(teamId)).toEqual(before);
    },
  );
});
