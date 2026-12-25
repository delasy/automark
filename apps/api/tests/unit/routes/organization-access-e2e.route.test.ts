import { OpenAPIHono } from "@hono/zod-openapi";
import { e2e, errors, httpStatus } from "@huglead/shared/constants";
import { ErrorResponseSchema } from "@huglead/shared/dtos";
import {
  type SeedOrganizationSubscriptionE2eBody,
  type SeedProductE2eBody,
  UpdateProductBodySchema,
} from "@huglead/shared/validators";
import type { MiddlewareHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";

const h = vi.hoisted(() => ({
  mockEnv: { E2E: true },
  mockDeleteSubscription: vi.fn<(organizationId: string) => Promise<void>>(),
  mockCreateSubscription: vi.fn<(data: unknown) => Promise<unknown>>(),
  mockCreateProduct: vi.fn<(data: unknown) => Promise<boolean>>(),
  mockFindProduct: vi.fn<(organizationId: string) => Promise<{ id: string } | null>>(),
  mockUpdateProduct: vi.fn<(id: string, data: unknown) => Promise<unknown>>(),
  mockRequireOrganizationOwner: vi.fn<(c: unknown, organizationId: string) => Promise<unknown>>(),
  userLimits: [] as Array<[number, number]>,
}));

vi.mock("../../../src/env.js", () => ({ env: h.mockEnv }));
vi.mock("@huglead/db", () => ({
  repositories: {
    organizationSubscription: {
      deleteByOrganizationId: h.mockDeleteSubscription,
      create: h.mockCreateSubscription,
    },
    product: {
      createIfOrganizationHasNone: h.mockCreateProduct,
      findByOrganizationId: h.mockFindProduct,
      update: h.mockUpdateProduct,
    },
  },
}));
vi.mock("../../../src/middlewares/organization.middleware.js", () => ({
  requireOrganizationOwner: h.mockRequireOrganizationOwner,
}));
vi.mock("../../../src/middlewares/limiter.middleware.js", () => ({
  userLimiter: (windowMs: number, limit: number): MiddlewareHandler => {
    h.userLimits.push([windowMs, limit]);
    return async (_c, next) => {
      await next();
    };
  },
}));

const { applyErrorHandler } = await import("../../../src/lib/error-handler.js");
const { registerOrganizationAccessE2eRoute } =
  await import("../../../src/routes/organization-access-e2e.route.js");
const { registerOrganizationLeadsE2eRoute } =
  await import("../../../src/routes/organization-leads-e2e.route.js");
const { registerOrganizationProductE2eRoute } =
  await import("../../../src/routes/organization-product-e2e.route.js");

const ORGANIZATION_ID = "22222222-2222-4222-8222-222222222222";
const FIXTURE_HEADERS = {
  [e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER]: e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE,
};
const PAST_DUE_SEED: SeedOrganizationSubscriptionE2eBody = { status: "past_due" };
const FINISHED_SEED: SeedProductE2eBody = { state: "finished" };

const owner: NonNullable<AppEnv["Variables"]["user"]> = {
  id: "u_owner",
  email: "owner@example.com",
  name: "Owner",
  emailVerified: true,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  image: null,
};

interface GuardedRouteCase {
  segment: string;
  body?: SeedOrganizationSubscriptionE2eBody | SeedProductE2eBody;
}

const SEED_ROUTE_CASES: ReadonlyArray<GuardedRouteCase> = [
  { segment: "lapsed" },
  { segment: "leads" },
  { segment: "product", body: FINISHED_SEED },
  { segment: "subscription", body: PAST_DUE_SEED },
];

function makeApp(user: AppEnv["Variables"]["user"] = owner) {
  const app = new OpenAPIHono<AppEnv>();
  applyErrorHandler(app);
  app.use("*", async (c, next) => {
    c.set("user", user);
    c.set("session", null);
    await next();
  });
  registerOrganizationAccessE2eRoute(app);
  registerOrganizationLeadsE2eRoute(app);
  registerOrganizationProductE2eRoute(app);
  return app;
}

function put(body?: unknown, headers: Record<string, string> = FIXTURE_HEADERS): RequestInit {
  if (body === undefined) {
    return { method: "PUT", headers };
  }

  return {
    method: "PUT",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  };
}

async function expectError(res: Response, status: number, message: string): Promise<void> {
  expect(res.status).toBe(status);
  expect(ErrorResponseSchema.parse(await res.json())).toEqual({ success: false, message });
}

function expectNothingWritten(): void {
  expect(h.mockDeleteSubscription).not.toHaveBeenCalled();
  expect(h.mockCreateSubscription).not.toHaveBeenCalled();
  expect(h.mockCreateProduct).not.toHaveBeenCalled();
  expect(h.mockUpdateProduct).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  h.mockEnv.E2E = true;
  h.userLimits.length = 0;
  h.mockRequireOrganizationOwner.mockResolvedValue({});
  h.mockDeleteSubscription.mockResolvedValue(undefined);
  h.mockCreateSubscription.mockResolvedValue({});
  h.mockFindProduct.mockResolvedValue(null);
});

describe.each(SEED_ROUTE_CASES)(
  "PUT /api/e2e/organizations/:organizationId/$segment guards",
  ({ segment, body }) => {
    const path = `/api/e2e/organizations/${ORGANIZATION_ID}/${segment}`;

    it("answers 401 without a session", async () => {
      await expectError(
        await makeApp(null).request(path, put(body, FIXTURE_HEADERS)),
        401,
        errors.UNAUTHORIZED,
      );
      expectNothingWritten();
    });

    it("answers 403 without the fixture header", async () => {
      await expectError(await makeApp().request(path, put(body, {})), 403, errors.FORBIDDEN);
      expectNothingWritten();
    });

    it("answers 400 for an organization id that isn't a uuid", async () => {
      const invalid = `/api/e2e/organizations/not-a-uuid/${segment}`;

      await expectError(
        await makeApp().request(invalid, put(body, FIXTURE_HEADERS)),
        400,
        errors.INVALID_DATA,
      );
      expect(h.mockRequireOrganizationOwner).not.toHaveBeenCalled();
      expectNothingWritten();
    });

    it("changes nothing for a caller who doesn't own the organization", async () => {
      h.mockRequireOrganizationOwner.mockRejectedValueOnce(
        new HTTPException(httpStatus.FORBIDDEN, { message: errors.FORBIDDEN }),
      );

      await expectError(
        await makeApp().request(path, put(body, FIXTURE_HEADERS)),
        403,
        errors.FORBIDDEN,
      );
      expectNothingWritten();
    });
  },
);

describe("PUT /api/e2e/organizations/:organizationId/subscription body", () => {
  const path = `/api/e2e/organizations/${ORGANIZATION_ID}/subscription`;

  it.each([
    ["no body", undefined],
    ["a missing status", { pendingCancel: true }],
    ["a status no subscription has", { status: "unpaid" }],
  ])("answers 400 and seeds nothing for %s", async (_label, body) => {
    await expectError(await makeApp().request(path, put(body)), 400, errors.INVALID_DATA);
    expectNothingWritten();
  });
});

describe("PUT /api/e2e/organizations/:organizationId/product", () => {
  const path = `/api/e2e/organizations/${ORGANIZATION_ID}/product`;

  it("answers 400 and seeds nothing for a state it doesn't know", async () => {
    await expectError(
      await makeApp().request(path, put({ state: "paid" })),
      400,
      errors.INVALID_DATA,
    );
    expectNothingWritten();
  });

  it("moves one product from state to state", async () => {
    for (const state of ["analyzing", "finished"]) {
      const res = await makeApp().request(path, put({ state }));
      expect(res.status).toBe(httpStatus.OK);
    }

    const [[analyzingId, analyzing] = [], [finishedId, finished] = []] =
      h.mockUpdateProduct.mock.calls;
    expect(finishedId).toBe(analyzingId);
    expect(analyzing).toMatchObject({ onboardingStep: "website", status: "building" });
    expect(finished).toMatchObject({ onboardingStep: null, status: "ready" });
  });

  it("seeds a targeting that the owner could have saved", async () => {
    await makeApp().request(path, put({ state: "targeted" }));

    const [[, seeded] = []] = h.mockUpdateProduct.mock.calls;
    const filled = expect.arrayContaining([expect.anything()]);
    expect(seeded).toMatchObject({
      ...UpdateProductBodySchema.parse(seeded),
      competitors: filled,
      exclusions: filled,
      keywords: filled,
      keywordSuggestions: filled,
      onboardingStep: "titles",
      status: "ready",
      targetCompanySizes: filled,
      targetCompanyTypes: filled,
      targetIndustries: filled,
      targetLocations: filled,
      targetTitles: filled,
    });
  });

  it.each<[SeedProductE2eBody["state"], object]>([
    ["analyzed", { onboardingStep: "website", status: "ready" }],
    ["failed", { onboardingStep: "website", status: "needs_description" }],
    ["previewed", { previewEndsAt: expect.any(Date), status: "ready" }],
    ["previewing", { previewEndsAt: expect.any(Date), status: "building" }],
  ])("seeds a product that is %s", async (state, expected) => {
    await makeApp().request(path, put({ state }));

    expect(h.mockUpdateProduct).toHaveBeenCalledExactlyOnceWith(
      expect.any(String),
      expect.objectContaining(expected),
    );
  });

  it("changes the product the organization already has", async () => {
    h.mockFindProduct.mockResolvedValue({ id: "described-by-hand" });

    await makeApp().request(path, put({ state: "analyzing" }));

    expect(h.mockUpdateProduct).toHaveBeenCalledExactlyOnceWith(
      "described-by-hand",
      expect.objectContaining({ status: "building" }),
    );
  });
});

describe.each(SEED_ROUTE_CASES)(
  "PUT /api/e2e/organizations/:organizationId/$segment outside E2E",
  ({ segment, body }) => {
    const path = `/api/e2e/organizations/${ORGANIZATION_ID}/${segment}`;

    it("isn't served", async () => {
      h.mockEnv.E2E = false;

      const res = await makeApp().request(path, put(body, FIXTURE_HEADERS));

      expect(res.status).toBe(httpStatus.NOT_FOUND);
      expect(h.userLimits).toEqual([]);
      expect(h.mockRequireOrganizationOwner).not.toHaveBeenCalled();
      expectNothingWritten();
    });
  },
);
