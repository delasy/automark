import { httpStatus } from "@automark/shared/constants";
import type { PlanCatalogResponse, SelfServePlanPricesDto } from "@automark/shared/dtos";
import { OpenAPIHono } from "@hono/zod-openapi";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";

const { mockGetSelfServePlanPrices } = vi.hoisted(() => ({
  mockGetSelfServePlanPrices: vi.fn<() => Promise<SelfServePlanPricesDto>>(),
}));

vi.mock("../../../src/lib/payments/paddle-price-catalog.js", () => ({
  getSelfServePlanPrices: mockGetSelfServePlanPrices,
}));

const { plansListHandler, plansListRoute } = await import("../../../src/routes/plans.route.js");

function makeApp() {
  const app = new OpenAPIHono<AppEnv>();
  app.openapi(plansListRoute, plansListHandler);

  return app;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/plans", () => {
  it("still returns the matrix with null prices when Paddle could not be read", async () => {
    const none = { monthly: null, annual: null };
    mockGetSelfServePlanPrices.mockResolvedValue({ solo: none, team: none, business: none });

    const res = await makeApp().request("/api/plans");
    const json = (await res.json()) as PlanCatalogResponse;

    expect(res.status).toBe(httpStatus.OK);
    expect(json.data.plans.map((entry) => entry.prices)).toEqual([none, none, none, none]);
  });
});
