import { e2e } from "@automark/shared/constants";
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
    requiresPaymentMethod: false,
    quantityMinimum: 1,
    quantityMaximum: 1,
  };
}

function trialPrice(id: string, lookupKey: string, amountMinor: number): PaddlePriceSummary {
  return {
    ...standardPrice(id, lookupKey, amountMinor),
    trialPeriod: { interval: "day", frequency: 7 },
    requiresPaymentMethod: true,
  };
}

const soloPrice = standardPrice("pri_solo", "solo_month", 2000);
const soloTrialPrice = trialPrice("pri_solo_trial", "solo_month_trial", 2000);
const teamPrice = standardPrice("pri_team", "team_month", 9900);
const teamTrialPrice = trialPrice("pri_team_trial", "team_month_trial", 9900);
const businessPrice = standardPrice("pri_business", "business_month", 24_900);
const businessTrialPrice = trialPrice("pri_business_trial", "business_month_trial", 24_900);

const allPrices: PaddlePriceSummary[] = [
  soloPrice,
  soloTrialPrice,
  teamPrice,
  teamTrialPrice,
  businessPrice,
  businessTrialPrice,
];

function billedYearly(price: PaddlePriceSummary): PaddlePriceSummary {
  return { ...price, billingCycle: { interval: "year", frequency: 1 } };
}

const soloYearPrice = billedYearly(standardPrice("pri_solo_year", "solo_year", 20_000));
const soloYearTrialPrice = billedYearly(
  trialPrice("pri_solo_year_trial", "solo_year_trial", 20_000),
);
const teamYearPrice = billedYearly(standardPrice("pri_team_year", "team_year", 99_000));
const teamYearTrialPrice = billedYearly(
  trialPrice("pri_team_year_trial", "team_year_trial", 99_000),
);
const businessYearPrice = billedYearly(
  standardPrice("pri_business_year", "business_year", 249_000),
);
const businessYearTrialPrice = billedYearly(
  trialPrice("pri_business_year_trial", "business_year_trial", 249_000),
);

const bothCyclePrices: PaddlePriceSummary[] = [
  ...allPrices,
  soloYearPrice,
  soloYearTrialPrice,
  teamYearPrice,
  teamYearTrialPrice,
  businessYearPrice,
  businessYearTrialPrice,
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
  it("resolves each plan's standard and trial price ids from their lookup keys", async () => {
    const catalog = makeCatalog(makePaddle());

    expect(await catalog.getPriceId({ plan: "solo", interval: "month", variant: "standard" })).toBe(
      "pri_solo",
    );
    expect(await catalog.getPriceId({ plan: "solo", interval: "month", variant: "trial" })).toBe(
      "pri_solo_trial",
    );
    expect(await catalog.getPriceId({ plan: "team", interval: "month", variant: "standard" })).toBe(
      "pri_team",
    );
    expect(await catalog.getPriceId({ plan: "team", interval: "month", variant: "trial" })).toBe(
      "pri_team_trial",
    );
    expect(
      await catalog.getPriceId({ plan: "business", interval: "month", variant: "standard" }),
    ).toBe("pri_business");
    expect(
      await catalog.getPriceId({ plan: "business", interval: "month", variant: "trial" }),
    ).toBe("pri_business_trial");
  });

  it("resolves each plan's annual standard and trial price ids from their year lookup keys", async () => {
    const catalog = makeCatalog(makePaddle(bothCyclePrices));

    expect(await catalog.getPriceId({ plan: "solo", interval: "year", variant: "standard" })).toBe(
      "pri_solo_year",
    );
    expect(await catalog.getPriceId({ plan: "solo", interval: "year", variant: "trial" })).toBe(
      "pri_solo_year_trial",
    );
    expect(await catalog.getPriceId({ plan: "team", interval: "year", variant: "standard" })).toBe(
      "pri_team_year",
    );
    expect(await catalog.getPriceId({ plan: "team", interval: "year", variant: "trial" })).toBe(
      "pri_team_year_trial",
    );
    expect(
      await catalog.getPriceId({ plan: "business", interval: "year", variant: "standard" }),
    ).toBe("pri_business_year");
    expect(await catalog.getPriceId({ plan: "business", interval: "year", variant: "trial" })).toBe(
      "pri_business_year_trial",
    );
  });

  it("keeps the monthly price ids apart from the annual ones of the same plan", async () => {
    const catalog = makeCatalog(makePaddle(bothCyclePrices));

    expect(await catalog.getPriceId({ plan: "team", interval: "month", variant: "standard" })).toBe(
      "pri_team",
    );
    expect(await catalog.getPriceId({ plan: "team", interval: "month", variant: "trial" })).toBe(
      "pri_team_trial",
    );
  });

  it("is undefined for an annual price while the product carries only monthly prices", async () => {
    const catalog = makeCatalog(makePaddle());

    expect(
      await catalog.getPriceId({ plan: "team", interval: "year", variant: "standard" }),
    ).toBeUndefined();
    expect(
      await catalog.getPriceId({ plan: "team", interval: "year", variant: "trial" }),
    ).toBeUndefined();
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
    const catalog = makeCatalog(makePaddle([price, teamYearTrialPrice]));

    expect(
      await catalog.getPriceId({ plan: "team", interval: "year", variant: "standard" }),
    ).toBeUndefined();
    expect(await catalog.getPlanSelectionForPriceId(price.id)).toBeUndefined();
  });

  it("ignores an annual trial price billed monthly", async () => {
    const price: PaddlePriceSummary = {
      ...teamYearTrialPrice,
      billingCycle: { interval: "month", frequency: 1 },
    };
    const catalog = makeCatalog(makePaddle([teamYearPrice, price]));

    expect(
      await catalog.getPriceId({ plan: "team", interval: "year", variant: "trial" }),
    ).toBeUndefined();
    expect(await catalog.getPlanSelectionForPriceId(price.id)).toBeUndefined();
  });

  it("lists the configured product's prices exactly once while the cache is warm", async () => {
    const paddle = makePaddle();
    const catalog = makeCatalog(paddle);

    await catalog.getPriceId({ plan: "solo", interval: "month", variant: "trial" });
    await catalog.getPriceId({ plan: "business", interval: "month", variant: "standard" });

    expect(paddle.listRecurringPrices).toHaveBeenCalledExactlyOnceWith("pro_plans");
  });

  it("re-reads Paddle once the cached listing has expired", async () => {
    vi.useFakeTimers();
    const paddle = makePaddle();
    const catalog = makeCatalog(paddle);

    await catalog.getPriceId({ plan: "team", interval: "month", variant: "trial" });
    vi.advanceTimersByTime(TTL_MS + 1);
    await catalog.getPriceId({ plan: "team", interval: "month", variant: "trial" });

    expect(paddle.listRecurringPrices).toHaveBeenCalledTimes(2);
  });

  it("shares one in-flight listing between concurrent callers", async () => {
    const paddle = makePaddle();
    const catalog = makeCatalog(paddle);

    const [team, business] = await Promise.all([
      catalog.getPriceId({ plan: "team", interval: "month", variant: "standard" }),
      catalog.getPriceId({ plan: "business", interval: "month", variant: "standard" }),
    ]);

    expect(team).toBe("pri_team");
    expect(business).toBe("pri_business");
    expect(paddle.listRecurringPrices).toHaveBeenCalledTimes(1);
  });

  it("is undefined for a plan Paddle holds no price for", async () => {
    const catalog = makeCatalog(makePaddle([teamPrice, teamTrialPrice]));

    expect(
      await catalog.getPriceId({ plan: "business", interval: "month", variant: "standard" }),
    ).toBeUndefined();
    expect(
      await catalog.getPriceId({ plan: "business", interval: "month", variant: "trial" }),
    ).toBeUndefined();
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
    const catalog = makeCatalog(makePaddle([price, teamTrialPrice]));

    expect(
      await catalog.getPriceId({ plan: "team", interval: "month", variant: "standard" }),
    ).toBeUndefined();
    expect(await catalog.getPlanSelectionForPriceId(price.id)).toBeUndefined();
  });

  it.each([
    { name: "no trial", price: { ...teamTrialPrice, trialPeriod: null } },
    {
      name: "the old 14-day trial",
      price: { ...teamTrialPrice, trialPeriod: { interval: "day", frequency: 14 } },
    },
    {
      name: "a one-week trial counted in weeks",
      price: { ...teamTrialPrice, trialPeriod: { interval: "week", frequency: 1 } },
    },
    {
      name: "no payment-method requirement",
      price: { ...teamTrialPrice, requiresPaymentMethod: false },
    },
    { name: "a quantity maximum above 1", price: { ...teamTrialPrice, quantityMaximum: 50 } },
  ])("ignores a trial price with $name", async ({ price }) => {
    const catalog = makeCatalog(makePaddle([teamPrice, price]));

    expect(
      await catalog.getPriceId({ plan: "team", interval: "month", variant: "trial" }),
    ).toBeUndefined();
    expect(await catalog.getPlanSelectionForPriceId(price.id)).toBeUndefined();
  });

  it("keeps the first price when two share a lookup key", async () => {
    const duplicate: PaddlePriceSummary = { ...teamTrialPrice, id: "pri_team_trial_duplicate" };
    const catalog = makeCatalog(makePaddle([teamPrice, teamTrialPrice, duplicate]));

    expect(await catalog.getPriceId({ plan: "team", interval: "month", variant: "trial" })).toBe(
      "pri_team_trial",
    );
    expect(await catalog.getPlanSelectionForPriceId("pri_team_trial_duplicate")).toEqual({
      plan: "team",
      interval: "month",
    });
  });

  it.each([
    { name: "belongs to no plan", lookupKey: "addon" },
    { name: "is the legacy per-seat Starter key", lookupKey: "starter_monthly" },
    { name: "is the legacy per-seat Business key", lookupKey: "business_monthly" },
  ])("ignores a price whose lookup key $name", async ({ lookupKey }) => {
    const stray: PaddlePriceSummary = { ...teamTrialPrice, id: "pri_stray", lookupKey };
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

    expect(
      await catalog.getPriceId({ plan: "team", interval: "month", variant: "trial" }),
    ).toBeUndefined();
    expect(paddle.listRecurringPrices).not.toHaveBeenCalled();
  });

  it("reads nothing and calls nothing when Paddle itself is unconfigured", async () => {
    const paddle = makePaddle();
    paddle.isConfigured.mockReturnValue(false);
    const catalog = makeCatalog(paddle);

    expect(
      await catalog.getPriceId({ plan: "team", interval: "month", variant: "trial" }),
    ).toBeUndefined();
    expect(paddle.listRecurringPrices).not.toHaveBeenCalled();
  });

  it("propagates a Paddle failure rather than reporting the plan as unpriced", async () => {
    const paddle = makePaddle();
    paddle.listRecurringPrices.mockRejectedValue(new Error("paddle down"));

    await expect(
      makeCatalog(paddle).getPriceId({ plan: "team", interval: "month", variant: "trial" }),
    ).rejects.toThrow("paddle down");
  });

  it("retries the listing on the next call after a failure", async () => {
    const paddle = makePaddle();
    paddle.listRecurringPrices.mockRejectedValueOnce(new Error("paddle down"));
    const catalog = makeCatalog(paddle);

    await expect(
      catalog.getPriceId({ plan: "team", interval: "month", variant: "trial" }),
    ).rejects.toThrow("paddle down");

    expect(await catalog.getPriceId({ plan: "team", interval: "month", variant: "trial" })).toBe(
      "pri_team_trial",
    );
    expect(paddle.listRecurringPrices).toHaveBeenCalledTimes(2);
  });
});

describe("PlanPriceCatalog.getPlanSelectionForPriceId", () => {
  it("resolves both price variants to their plan", async () => {
    const catalog = makeCatalog(makePaddle());

    expect(await catalog.getPlanSelectionForPriceId("pri_solo")).toEqual({
      plan: "solo",
      interval: "month",
    });
    expect(await catalog.getPlanSelectionForPriceId("pri_solo_trial")).toEqual({
      plan: "solo",
      interval: "month",
    });
    expect(await catalog.getPlanSelectionForPriceId("pri_business")).toEqual({
      plan: "business",
      interval: "month",
    });
    expect(await catalog.getPlanSelectionForPriceId("pri_business_trial")).toEqual({
      plan: "business",
      interval: "month",
    });
  });

  it("resolves both annual price variants to their plan billed yearly", async () => {
    const catalog = makeCatalog(makePaddle(bothCyclePrices));

    expect(await catalog.getPlanSelectionForPriceId("pri_team_year")).toEqual({
      plan: "team",
      interval: "year",
    });
    expect(await catalog.getPlanSelectionForPriceId("pri_team_year_trial")).toEqual({
      plan: "team",
      interval: "year",
    });
    expect(await catalog.getPlanSelectionForPriceId("pri_solo_year")).toEqual({
      plan: "solo",
      interval: "year",
    });
    expect(await catalog.getPlanSelectionForPriceId("pri_business_year_trial")).toEqual({
      plan: "business",
      interval: "year",
    });
  });

  it("forces one refresh before concluding a price is unknown", async () => {
    const paddle = makePaddle([teamPrice, teamTrialPrice]);
    const catalog = makeCatalog(paddle);

    await catalog.getPriceId({ plan: "team", interval: "month", variant: "trial" });
    paddle.listRecurringPrices.mockResolvedValue(allPrices);

    expect(await catalog.getPlanSelectionForPriceId("pri_business")).toEqual({
      plan: "business",
      interval: "month",
    });
    expect(paddle.listRecurringPrices).toHaveBeenCalledTimes(2);
  });

  it("does not refresh again when the listing it missed against was just fetched", async () => {
    const paddle = makePaddle([teamPrice, teamTrialPrice]);

    expect(await makeCatalog(paddle).getPlanSelectionForPriceId("pri_business")).toBeUndefined();
    expect(paddle.listRecurringPrices).toHaveBeenCalledTimes(1);
  });

  it("is undefined for a price the refreshed listing still does not hold", async () => {
    const paddle = makePaddle([teamPrice, teamTrialPrice]);
    const catalog = makeCatalog(paddle);

    await catalog.getPriceId({ plan: "team", interval: "month", variant: "trial" });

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
    const paddle = makePaddle([teamPrice, teamTrialPrice]);
    const catalog = makeCatalog(paddle);

    await catalog.getPriceId({ plan: "team", interval: "month", variant: "trial" });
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
    expect(await makeCatalog(makePaddle([teamYearPrice, teamYearTrialPrice])).listPrices()).toEqual(
      {
        solo: unpriced,
        team: { monthly: null, annual: { amount: 990, currency: "USD" } },
        business: unpriced,
      },
    );
  });

  it.each([
    { name: "standard", prices: [...allPrices, teamYearTrialPrice] },
    { name: "trial", prices: [...allPrices, teamYearPrice] },
  ])("leaves the annual cycle null when its $name price is missing", async ({ prices }) => {
    const listed = await makeCatalog(makePaddle(prices)).listPrices();

    expect(listed.team).toEqual({ monthly: { amount: 99, currency: "USD" }, annual: null });
  });

  it("shows the annual standard price's amount, the one that renews", async () => {
    const discountedTrial = { ...teamYearTrialPrice, amountMinor: 49_000 };

    const listed = await makeCatalog(makePaddle([teamYearPrice, discountedTrial])).listPrices();

    expect(listed.team.annual).toEqual({ amount: 990, currency: "USD" });
  });

  it("shows the standard price's amount, the one that renews", async () => {
    const discountedTrial = { ...teamTrialPrice, amountMinor: 4900 };

    expect(await makeCatalog(makePaddle([teamPrice, discountedTrial])).listPrices()).toEqual({
      solo: unpriced,
      team: { monthly: { amount: 99, currency: "USD" }, annual: null },
      business: unpriced,
    });
  });

  it("leaves a plan null unless both its standard and trial prices are valid", async () => {
    expect(
      await makeCatalog(
        makePaddle([soloPrice, teamTrialPrice, businessPrice, businessTrialPrice]),
      ).listPrices(),
    ).toEqual({
      solo: unpriced,
      team: unpriced,
      business: { monthly: { amount: 249, currency: "USD" }, annual: null },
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
    expect(
      await planPriceCatalog.getPriceId({ plan: "team", interval: "month", variant: "trial" }),
    ).toBeUndefined();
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
