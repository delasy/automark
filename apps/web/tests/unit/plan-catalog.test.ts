import { httpStatus, planKeys } from "@automark/shared/constants";
import type { PlanCatalogEntryDto } from "@automark/shared/dtos";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getPlanCatalog } from "../../src/lib/plan-catalog";

const { reportError } = vi.hoisted(() => ({ reportError: vi.fn() }));

vi.mock("../../src/lib/error-reporting", () => ({ reportError }));
vi.mock("../../src/env/client", () => ({
  clientEnv: { NEXT_PUBLIC_API_URL: "https://api.example.test" },
}));

const PLANS: PlanCatalogEntryDto[] = [
  {
    plan: "solo",
    prices: {
      monthly: { amount: 29, currency: "USD" },
      annual: { amount: 290, currency: "USD" },
    },
  },
];

const UNAVAILABLE = planKeys.map((plan) => ({ plan, prices: { monthly: null, annual: null } }));

function stubFetch(response: Response | Error): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async () => {
    if (response instanceof Error) {
      throw response;
    }

    return response;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  reportError.mockReset();
});

describe("getPlanCatalog", () => {
  it("returns the api's plan prices", async () => {
    const fetchMock = stubFetch(Response.json({ success: true, data: { plans: PLANS } }));

    await expect(getPlanCatalog()).resolves.toEqual(PLANS);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.example.test/api/plans",
      expect.objectContaining({ headers: { accept: "application/json" } }),
    );
    expect(reportError).not.toHaveBeenCalled();
  });

  it("falls back to unpriced plans and reports a failed response", async () => {
    stubFetch(new Response("down", { status: httpStatus.SERVICE_UNAVAILABLE }));

    await expect(getPlanCatalog()).resolves.toEqual(UNAVAILABLE);
    expect(reportError).toHaveBeenCalledWith(
      expect.objectContaining({ message: "GET /api/plans answered 503" }),
      { extra: { phase: "landing_plan_catalog" } },
    );
  });

  it("falls back to unpriced plans on an unexpected body", async () => {
    stubFetch(Response.json({ success: true, data: { plans: "none" } }));

    await expect(getPlanCatalog()).resolves.toEqual(UNAVAILABLE);
    expect(reportError).toHaveBeenCalledWith(
      expect.objectContaining({ message: "GET /api/plans answered an unexpected body" }),
      { extra: { phase: "landing_plan_catalog" } },
    );
  });

  it("falls back to unpriced plans when the request fails", async () => {
    const failure = new TypeError("fetch failed");
    stubFetch(failure);

    await expect(getPlanCatalog()).resolves.toEqual(UNAVAILABLE);
    expect(reportError).toHaveBeenCalledWith(failure, {
      extra: { phase: "landing_plan_catalog" },
    });
  });
});
