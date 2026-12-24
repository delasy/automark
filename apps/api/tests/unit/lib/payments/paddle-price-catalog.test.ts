import { e2e } from "@huglead/shared/constants";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import type {
  PaddlePriceSummary,
  PaddleProvider,
} from "../../../../src/lib/payments/paddle-provider.js";

const { mockCaptureException, mockEnv } = vi.hoisted(() => ({
  mockCaptureException: vi.fn(),
  mockEnv: {
    E2E: false,
    PADDLE_API_KEY: "pdl-env-key" as string | undefined,
    PADDLE_ENVIRONMENT: "sandbox" as "sandbox" | "production",
    PADDLE_TEAM_PLAN_PRODUCT_ID: undefined as string | undefined,
  },
}));

vi.mock("../../../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../src/lib/error-reporting.js")>()),
  reportError: mockCaptureException,
}));
vi.mock("../../../../src/env.js", () => ({ env: mockEnv }));
vi.mock("@paddle/paddle-node-sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@paddle/paddle-node-sdk")>();
  return { ...actual, Paddle: class {} };
});

const { getPlanPricesOrE2eFixture, getSelfServePlanPrices, planPriceCatalog, PlanPriceCatalog } =
  await import("../../../../src/lib/payments/paddle-price-catalog.js");

const TTL_MS = 60_000;

const unpriced = { monthly: null, annual: null };

function standardPrice(id: string, lookupKey: string, amountMinor: number): PaddlePriceSummary {
  return {
    id,
    lookupKey,
    amountMinor,
    currency: "USD",
    billingCycle: { interval: "month", frequency: 1 },
    trialPeriod: null,
    quantityMinimum: 1,
    quantityMaximum: 1,
  };
}

const soloPrice = standardPrice("pri_solo", "solo_month", 2000);
const teamPrice = standardPrice("pri_team", "team_month", 9900);
const businessPrice = standardPrice("pri_business", "business_month", 24_900);

const teamTrialPrice: PaddlePriceSummary = {
  ...standardPrice("pri_team_trial", "team_month_trial", 9900),
  trialPeriod: { interval: "day", frequency: 7 },
};

const allPrices: PaddlePriceSummary[] = [soloPrice, teamPrice, businessPrice];

function billedYearly(price: PaddlePriceSummary): PaddlePriceSummary {
  return { ...price, billingCycle: { interval: "year", frequency: 1 } };
}

const soloYearPrice = billedYearly(standardPrice("pri_solo_year", "solo_year", 20_000));
const teamYearPrice = billedYearly(standardPrice("pri_team_year", "team_year", 99_000));
const businessYearPrice = billedYearly(
  standardPrice("pri_business_year", "business_year", 249_000),
);

const bothCyclePrices: PaddlePriceSummary[] = [
  ...allPrices,
  soloYearPrice,
  teamYearPrice,
  businessYearPrice,
];

type CatalogPaddle = ReturnType<
  typeof mockDeep<Pick<PaddleProvider, "isConfigured" | "listRecurringPrices">>
>;

function makePaddle(prices: PaddlePriceSummary[] = allPrices): CatalogPaddle {
  const paddle = mockDeep<Pick<PaddleProvider, "isConfigured" | "listRecurringPrices">>();
  paddle.isConfigured.mockReturnValue(true);
  paddle.listRecurringPrices.mockResolvedValue(prices);

  return paddle;
}

function makeCatalog(paddle: CatalogPaddle) {
  return new PlanPriceCatalog({ paddle, productId: "pro_plans", ttlMs: TTL_MS });
}

function makeUnconfiguredCatalog(paddle: CatalogPaddle) {
  return new PlanPriceCatalog({ paddle, productId: undefined, ttlMs: TTL_MS });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  mockEnv.E2E = false;
  mockEnv.PADDLE_API_KEY = "pdl-env-key";
});

describe("PlanPriceCatalog.getPriceId", () => {
  it.each([
    { plan: "solo", interval: "month", priceId: "pri_solo" },
    { plan: "team", interval: "month", priceId: "pri_team" },
    { plan: "business", interval: "month", priceId: "pri_business" },
    { plan: "solo", interval: "year", priceId: "pri_solo_year" },
    { plan: "team", interval: "year", priceId: "pri_team_year" },
    { plan: "business", interval: "year", priceId: "pri_business_year" },
  ] as const)(
    "resolves the $plan plan billed every $interval to its own price id",
    async ({ plan, interval, priceId }) => {
      const catalog = makeCatalog(makePaddle(bothCyclePrices));

      expect(await catalog.getPriceId({ plan, interval })).toBe(priceId);
    },
  );

  it("is undefined for an annual price while the product carries only monthly prices", async () => {
    const catalog = makeCatalog(makePaddle());

    expect(await catalog.getPriceId({ plan: "team", interval: "year" })).toBeUndefined();
  });

  it("never falls back to a price whose lookup key ends in _trial", async () => {
    const catalog = makeCatalog(makePaddle([teamTrialPrice]));

    expect(await catalog.getPriceId({ plan: "team", interval: "month" })).toBeUndefined();
    expect(await catalog.getPlanSelectionForPriceId(teamTrialPrice.id)).toBeUndefined();
    expect((await catalog.listPrices()).team).toEqual(unpriced);
  });

  it.each([
    {
      name: "a monthly cycle",
      price: { ...teamYearPrice, billingCycle: { interval: "month", frequency: 1 } },
    },
    {
      name: "a two-year cycle",
      price: { ...teamYearPrice, billingCycle: { interval: "year", frequency: 2 } },
    },
    {
      name: "a 7-day trial",
      price: { ...teamYearPrice, trialPeriod: { interval: "day", frequency: 7 } },
    },
  ])("ignores an annual standard price with $name", async ({ price }) => {
    const catalog = makeCatalog(makePaddle([price]));

    expect(await catalog.getPriceId({ plan: "team", interval: "year" })).toBeUndefined();
    expect(await catalog.getPlanSelectionForPriceId(price.id)).toBeUndefined();
  });

  it("lists the configured product's prices exactly once while the cache is warm", async () => {
    const paddle = makePaddle();
    const catalog = makeCatalog(paddle);

    await catalog.getPriceId({ plan: "solo", interval: "month" });
    await catalog.getPriceId({ plan: "business", interval: "month" });

    expect(paddle.listRecurringPrices).toHaveBeenCalledExactlyOnceWith("pro_plans");
  });

  it("re-reads Paddle once the cached listing has expired", async () => {
    vi.useFakeTimers();
    const paddle = makePaddle();
    const catalog = makeCatalog(paddle);

    await catalog.getPriceId({ plan: "team", interval: "month" });
    vi.advanceTimersByTime(TTL_MS + 1);
    await catalog.getPriceId({ plan: "team", interval: "month" });

    expect(paddle.listRecurringPrices).toHaveBeenCalledTimes(2);
  });

  it("shares one in-flight listing between concurrent callers", async () => {
    const paddle = makePaddle();
    const catalog = makeCatalog(paddle);

    const [team, business] = await Promise.all([
      catalog.getPriceId({ plan: "team", interval: "month" }),
      catalog.getPriceId({ plan: "business", interval: "month" }),
    ]);

    expect(team).toBe("pri_team");
    expect(business).toBe("pri_business");
    expect(paddle.listRecurringPrices).toHaveBeenCalledTimes(1);
  });

  it("is undefined for a plan Paddle holds no price for", async () => {
    const catalog = makeCatalog(makePaddle([teamPrice]));

    expect(await catalog.getPriceId({ plan: "business", interval: "month" })).toBeUndefined();
  });

  it.each([
    {
      name: "a yearly cycle",
      price: { ...teamPrice, billingCycle: { interval: "year", frequency: 1 } },
    },
    {
      name: "a two-month cycle",
      price: { ...teamPrice, billingCycle: { interval: "month", frequency: 2 } },
    },
    { name: "no billing cycle", price: { ...teamPrice, billingCycle: null } },
    { name: "a quantity minimum above 1", price: { ...teamPrice, quantityMinimum: 2 } },
    { name: "a quantity maximum above 1", price: { ...teamPrice, quantityMaximum: 50 } },
    {
      name: "a trial on the standard key",
      price: { ...teamPrice, trialPeriod: { interval: "day", frequency: 7 } },
    },
  ])("ignores a standard price with $name", async ({ price }) => {
    const catalog = makeCatalog(makePaddle([price]));

    expect(await catalog.getPriceId({ plan: "team", interval: "month" })).toBeUndefined();
    expect(await catalog.getPlanSelectionForPriceId(price.id)).toBeUndefined();
  });

  it("keeps the first price when two share a lookup key", async () => {
    const duplicate: PaddlePriceSummary = { ...teamPrice, id: "pri_team_duplicate" };
    const catalog = makeCatalog(makePaddle([teamPrice, duplicate]));

    expect(await catalog.getPriceId({ plan: "team", interval: "month" })).toBe("pri_team");
    expect(await catalog.getPlanSelectionForPriceId("pri_team_duplicate")).toEqual({
      plan: "team",
      interval: "month",
    });
  });

  it.each([
    { name: "belongs to no plan", lookupKey: "addon" },
    { name: "is the legacy per-seat Starter key", lookupKey: "starter_monthly" },
    { name: "is the legacy per-seat Business key", lookupKey: "business_monthly" },
  ])("ignores a price whose lookup key $name", async ({ lookupKey }) => {
    const stray: PaddlePriceSummary = { ...teamPrice, id: "pri_stray", lookupKey };
    const catalog = makeCatalog(makePaddle([stray]));

    expect(await catalog.getPlanSelectionForPriceId("pri_stray")).toBeUndefined();
    expect(await catalog.listPrices()).toEqual({
      solo: unpriced,
      team: unpriced,
      business: unpriced,
    });
  });

  it("reads nothing and calls nothing when no product id is configured", async () => {
    const paddle = makePaddle();
    const catalog = makeUnconfiguredCatalog(paddle);

    expect(await catalog.getPriceId({ plan: "team", interval: "month" })).toBeUndefined();
    expect(paddle.listRecurringPrices).not.toHaveBeenCalled();
  });

  it("reads nothing and calls nothing when Paddle itself is unconfigured", async () => {
    const paddle = makePaddle();
    paddle.isConfigured.mockReturnValue(false);
    const catalog = makeCatalog(paddle);

    expect(await catalog.getPriceId({ plan: "team", interval: "month" })).toBeUndefined();
    expect(paddle.listRecurringPrices).not.toHaveBeenCalled();
  });

  it("propagates a Paddle failure rather than reporting the plan as unpriced", async () => {
    const paddle = makePaddle();
    paddle.listRecurringPrices.mockRejectedValue(new Error("paddle down"));

    await expect(
      makeCatalog(paddle).getPriceId({ plan: "team", interval: "month" }),
    ).rejects.toThrow("paddle down");
  });

  it("retries the listing on the next call after a failure", async () => {
    const paddle = makePaddle();
    paddle.listRecurringPrices.mockRejectedValueOnce(new Error("paddle down"));
    const catalog = makeCatalog(paddle);

    await expect(catalog.getPriceId({ plan: "team", interval: "month" })).rejects.toThrow(
      "paddle down",
    );

    expect(await catalog.getPriceId({ plan: "team", interval: "month" })).toBe("pri_team");
    expect(paddle.listRecurringPrices).toHaveBeenCalledTimes(2);
  });
});

describe("PlanPriceCatalog.getPlanSelectionForPriceId", () => {
  it("resolves a price to its plan and billing cycle", async () => {
    const catalog = makeCatalog(makePaddle(bothCyclePrices));

    expect(await catalog.getPlanSelectionForPriceId("pri_business")).toEqual({
      plan: "business",
      interval: "month",
    });
    expect(await catalog.getPlanSelectionForPriceId("pri_team_year")).toEqual({
      plan: "team",
      interval: "year",
    });
  });

  it("forces one refresh before concluding a price is unknown", async () => {
    const paddle = makePaddle([teamPrice]);
    const catalog = makeCatalog(paddle);

    await catalog.getPriceId({ plan: "team", interval: "month" });
    paddle.listRecurringPrices.mockResolvedValue(allPrices);

    expect(await catalog.getPlanSelectionForPriceId("pri_business")).toEqual({
      plan: "business",
      interval: "month",
    });
    expect(paddle.listRecurringPrices).toHaveBeenCalledTimes(2);
  });

  it("does not refresh again when the listing it missed against was just fetched", async () => {
    const paddle = makePaddle([teamPrice]);

    expect(await makeCatalog(paddle).getPlanSelectionForPriceId("pri_business")).toBeUndefined();
    expect(paddle.listRecurringPrices).toHaveBeenCalledTimes(1);
  });

  it("is undefined for a price the refreshed listing still does not hold", async () => {
    const paddle = makePaddle([teamPrice]);
    const catalog = makeCatalog(paddle);

    await catalog.getPriceId({ plan: "team", interval: "month" });

    expect(await catalog.getPlanSelectionForPriceId("pri_unknown")).toBeUndefined();
    expect(paddle.listRecurringPrices).toHaveBeenCalledTimes(2);
  });

  it("throws when the catalog cannot be read at all, so the caller can be retried", async () => {
    const paddle = makePaddle();
    paddle.listRecurringPrices.mockRejectedValue(new Error("paddle down"));

    await expect(makeCatalog(paddle).getPlanSelectionForPriceId("pri_team")).rejects.toThrow(
      "paddle down",
    );
  });

  it("throws when the forced refresh fails, rather than calling the price unknown", async () => {
    const paddle = makePaddle([teamPrice]);
    const catalog = makeCatalog(paddle);

    await catalog.getPriceId({ plan: "team", interval: "month" });
    paddle.listRecurringPrices.mockRejectedValue(new Error("paddle down"));

    await expect(catalog.getPlanSelectionForPriceId("pri_business")).rejects.toThrow("paddle down");
  });
});

describe("PlanPriceCatalog.listPrices", () => {
  it("reads each plan's monthly amount in whole units and leaves annual null without annual prices", async () => {
    expect(await makeCatalog(makePaddle()).listPrices()).toEqual({
      solo: { monthly: { amount: 20, currency: "USD" }, annual: null },
      team: { monthly: { amount: 99, currency: "USD" }, annual: null },
      business: { monthly: { amount: 249, currency: "USD" }, annual: null },
    });
  });

  it("reads each plan's monthly and annual amounts once the product carries both cycles", async () => {
    expect(await makeCatalog(makePaddle(bothCyclePrices)).listPrices()).toEqual({
      solo: { monthly: { amount: 20, currency: "USD" }, annual: { amount: 200, currency: "USD" } },
      team: { monthly: { amount: 99, currency: "USD" }, annual: { amount: 990, currency: "USD" } },
      business: {
        monthly: { amount: 249, currency: "USD" },
        annual: { amount: 2490, currency: "USD" },
      },
    });
  });

  it("prices the annual cycle on its own when the monthly prices are missing", async () => {
    expect(await makeCatalog(makePaddle([teamYearPrice])).listPrices()).toEqual({
      solo: unpriced,
      team: { monthly: null, annual: { amount: 990, currency: "USD" } },
      business: unpriced,
    });
  });

  it("reports a Paddle failure and answers with no prices, so the page still renders", async () => {
    const paddle = makePaddle();
    const failure = new Error("paddle down");
    paddle.listRecurringPrices.mockRejectedValue(failure);

    expect(await makeCatalog(paddle).listPrices()).toEqual({
      solo: unpriced,
      team: unpriced,
      business: unpriced,
    });
    expect(mockCaptureException).toHaveBeenCalledWith(failure, {
      extra: { phase: "team_plan_price_catalog" },
    });
  });
});

describe("the process-wide plan price catalog", () => {
  it("is empty while Paddle has no product id configured", async () => {
    expect(await planPriceCatalog.getPriceId({ plan: "team", interval: "month" })).toBeUndefined();
    expect(await planPriceCatalog.getPlanSelectionForPriceId("pri_team")).toBeUndefined();
    expect(await getSelfServePlanPrices()).toEqual({
      solo: unpriced,
      team: unpriced,
      business: unpriced,
    });
  });

  it("prices the team plan view from the e2e fixture catalog while E2E runs without a Paddle key, leaving the public catalog unpriced", async () => {
    mockEnv.E2E = true;
    mockEnv.PADDLE_API_KEY = undefined;
    vi.resetModules();
    const unconfigured = await import("../../../../src/lib/payments/paddle-price-catalog.js");

    expect(await unconfigured.getPlanPricesOrE2eFixture()).toEqual(e2e.PLAN_PRICES);
    expect(await unconfigured.getSelfServePlanPrices()).toEqual({
      solo: unpriced,
      team: unpriced,
      business: unpriced,
    });
  });

  it("never serves the e2e fixture prices outside E2E, even without a Paddle key", async () => {
    mockEnv.E2E = false;
    mockEnv.PADDLE_API_KEY = undefined;
    vi.resetModules();
    const unconfigured = await import("../../../../src/lib/payments/paddle-price-catalog.js");

    expect(await unconfigured.getPlanPricesOrE2eFixture()).toEqual({
      solo: unpriced,
      team: unpriced,
      business: unpriced,
    });
  });

  it("prices the team plan view from the Paddle catalog in E2E once a Paddle key is set", async () => {
    const catalogPrices = { solo: unpriced, team: unpriced, business: unpriced };

    mockEnv.E2E = true;
    expect(await getPlanPricesOrE2eFixture()).toEqual(catalogPrices);
  });
});
