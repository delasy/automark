import fc from "fast-check";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import type {
  PaddlePriceSummary,
  PaddleProvider,
} from "../../../../src/lib/payments/paddle-provider.js";

const { mockReportError, mockEnv } = vi.hoisted(() => ({
  mockReportError: vi.fn(),
  mockEnv: {
    PADDLE_API_KEY: "pdl-env-key" as string | undefined,
    PADDLE_ENVIRONMENT: "sandbox" as "sandbox" | "production",
    PADDLE_ORGANIZATION_PLAN_PRODUCT_ID: undefined as string | undefined,
  },
}));

vi.mock("../../../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
}));
vi.mock("../../../../src/env.js", () => ({ env: mockEnv }));
vi.mock("@paddle/paddle-node-sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@paddle/paddle-node-sdk")>();
  return { ...actual, Paddle: class {} };
});

const { planPriceCatalog, PlanPriceCatalog } =
  await import("../../../../src/lib/payments/paddle-price-catalog.js");

const TTL_MS = 60_000;

const planPrice: PaddlePriceSummary = {
  id: "pri_plan",
  lookupKey: "organization_month",
  amountMinor: 9900,
  currency: "USD",
  billingCycle: { interval: "month", frequency: 1 },
  trialPeriod: null,
  quantityMinimum: 1,
  quantityMaximum: 1,
  countryPriceCount: 0,
};

const formerPrice: PaddlePriceSummary = { ...planPrice, id: "pri_former", amountMinor: 10_000 };
const otherPrice: PaddlePriceSummary = { ...planPrice, id: "pri_other", amountMinor: 12_000 };

type CatalogPaddle = ReturnType<
  typeof mockDeep<Pick<PaddleProvider, "isConfigured" | "listPrices">>
>;

function makePaddle(prices: PaddlePriceSummary[] = [planPrice]): CatalogPaddle {
  const paddle = mockDeep<Pick<PaddleProvider, "isConfigured" | "listPrices">>();
  paddle.isConfigured.mockReturnValue(true);
  paddle.listPrices.mockResolvedValue(prices);

  return paddle;
}

function makeCatalog(paddle: CatalogPaddle) {
  return new PlanPriceCatalog({ paddle, productId: "pro_plan", ttlMs: TTL_MS });
}

function reportedPriceIds(): unknown[] {
  return mockReportError.mock.calls.map(([, context]) => context.extra.paddlePriceId);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("PlanPriceCatalog.getCheckoutPriceId", () => {
  it("answers the product's price that matches the plan, and reports nothing", async () => {
    const paddle = makePaddle();

    expect(await makeCatalog(paddle).getCheckoutPriceId()).toBe("pri_plan");
    expect(paddle.listPrices).toHaveBeenCalledExactlyOnceWith("pro_plan");
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("still sells a price that carries the lookup key from before the rename", async () => {
    const paddle = makePaddle([{ ...planPrice, lookupKey: "team_month" }]);

    expect(await makeCatalog(paddle).getCheckoutPriceId()).toBe("pri_plan");
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it.each([
    { name: "next to the plan's price", prices: [formerPrice, planPrice], expected: "pri_plan" },
    { name: "alone", prices: [formerPrice], expected: undefined },
  ])("never sells the former price listed $name, and reports nothing", async (listed) => {
    expect(await makeCatalog(makePaddle(listed.prices)).getCheckoutPriceId()).toBe(listed.expected);
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: "another lookup key",
      price: { ...planPrice, lookupKey: "business_month" },
      mismatch: "lookup_key is business_month, not organization_month",
    },
    {
      name: "no lookup key",
      price: { ...planPrice, lookupKey: null },
      mismatch: "lookup_key is none, not organization_month",
    },
    {
      name: "a yearly cycle",
      price: { ...planPrice, billingCycle: { interval: "year", frequency: 1 } },
      mismatch: "billing_cycle is 1 year, not 1 month",
    },
    {
      name: "a two-month cycle",
      price: { ...planPrice, billingCycle: { interval: "month", frequency: 2 } },
      mismatch: "billing_cycle is 2 month, not 1 month",
    },
    {
      name: "no billing cycle",
      price: { ...planPrice, billingCycle: null },
      mismatch: "billing_cycle is none, not 1 month",
    },
    {
      name: "a trial",
      price: { ...planPrice, trialPeriod: { interval: "day", frequency: 7 } },
      mismatch: "trial_period is 7 day, not none",
    },
    {
      name: "a quantity above 1",
      price: { ...planPrice, quantityMaximum: 50 },
      mismatch: "quantity is 1 to 50, not 1 to 1",
    },
    {
      name: "another amount",
      price: { ...planPrice, amountMinor: 12_000 },
      mismatch: "amount is 12000, not 9900",
    },
    {
      name: "another currency",
      price: { ...planPrice, currency: "EUR" },
      mismatch: "currency is EUR, not USD",
    },
    {
      name: "a price of its own for some countries",
      price: { ...planPrice, countryPriceCount: 2 },
      mismatch: "country_prices is 2, not 0",
    },
  ])("counts a price with $name as missing and reports it", async ({ price, mismatch }) => {
    expect(await makeCatalog(makePaddle([price])).getCheckoutPriceId()).toBeUndefined();
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(
      new Error("Paddle price does not match the plan"),
      {
        extra: {
          phase: "organization_plan_price_catalog",
          paddlePriceId: "pri_plan",
          mismatches: [mismatch],
        },
      },
    );
  });

  it("only ever sells a price of exactly 99 USD a month without a trial, recognizes the same at the former 100 USD, and reports every other one", async () => {
    const PeriodArb = fc.record({
      interval: fc.constantFrom("day", "week", "month", "year"),
      frequency: fc.integer({ min: 1, max: 3 }),
    });
    const PriceArb = fc.record({
      lookupKey: fc.constantFrom(
        "organization_month",
        "team_month",
        "organization_year",
        "team_year",
        null,
      ),
      amountMinor: fc.oneof(fc.constantFrom(9900, 10_000), fc.integer({ min: 0, max: 20_000 })),
      currency: fc.constantFrom("USD", "EUR"),
      billingCycle: fc.oneof(
        fc.constant({ interval: "month", frequency: 1 }),
        fc.option(PeriodArb, { nil: null }),
      ),
      trialPeriod: fc.option(PeriodArb, { nil: null }),
      quantityMinimum: fc.integer({ min: 1, max: 2 }),
      quantityMaximum: fc.integer({ min: 1, max: 3 }),
      countryPriceCount: fc.integer({ min: 0, max: 1 }),
    });

    await fc.assert(
      fc.asyncProperty(fc.array(PriceArb, { maxLength: 6 }), async (drafts) => {
        mockReportError.mockClear();
        const prices = drafts.map((draft, index) => ({ ...draft, id: `pri_${index}` }));

        const catalog = makeCatalog(makePaddle(prices));
        const priceId = await catalog.getCheckoutPriceId();
        const reported = reportedPriceIds();

        const recognized = prices.filter(
          (price) =>
            (price.lookupKey === "organization_month" || price.lookupKey === "team_month") &&
            (price.amountMinor === 9900 || price.amountMinor === 10_000) &&
            price.currency === "USD" &&
            price.billingCycle?.interval === "month" &&
            price.billingCycle.frequency === 1 &&
            price.trialPeriod === null &&
            price.quantityMinimum === 1 &&
            price.quantityMaximum === 1 &&
            price.countryPriceCount === 0,
        );
        const others = prices.filter((price) => !recognized.includes(price));

        expect(priceId).toBe(recognized.find((price) => price.amountMinor === 9900)?.id);
        expect(reported).toEqual(others.map(({ id }) => id));

        for (const price of prices) {
          expect(await catalog.isPlanPrice(price.id)).toBe(recognized.includes(price));
        }
      }),
    );
  });

  it("re-reads Paddle for every checkout, so an amount changed under the same id is caught", async () => {
    const paddle = makePaddle();
    const catalog = makeCatalog(paddle);

    expect(await catalog.getCheckoutPriceId()).toBe("pri_plan");
    paddle.listPrices.mockResolvedValue([{ ...planPrice, amountMinor: 12_000 }]);

    expect(await catalog.getCheckoutPriceId()).toBeUndefined();
  });

  it("calls nothing when no product id is configured", async () => {
    const paddle = makePaddle();
    const catalog = new PlanPriceCatalog({ paddle, productId: undefined, ttlMs: TTL_MS });

    expect(await catalog.getCheckoutPriceId()).toBeUndefined();
    expect(paddle.listPrices).not.toHaveBeenCalled();
  });

  it("calls nothing when Paddle itself is unconfigured", async () => {
    const paddle = makePaddle();
    paddle.isConfigured.mockReturnValue(false);

    expect(await makeCatalog(paddle).getCheckoutPriceId()).toBeUndefined();
    expect(paddle.listPrices).not.toHaveBeenCalled();
  });

  it("passes a Paddle failure on rather than calling the price missing, then recovers", async () => {
    const paddle = makePaddle();
    paddle.listPrices.mockRejectedValueOnce(new Error("paddle down"));
    const catalog = makeCatalog(paddle);

    await expect(catalog.getCheckoutPriceId()).rejects.toThrow("paddle down");
    expect(await catalog.getCheckoutPriceId()).toBe("pri_plan");
  });
});

describe("PlanPriceCatalog.isPlanPrice", () => {
  it("tells the plan's price, now and before, from every other price", async () => {
    const catalog = makeCatalog(makePaddle([otherPrice, formerPrice, planPrice]));

    expect(await catalog.isPlanPrice("pri_plan")).toBe(true);
    expect(await catalog.isPlanPrice("pri_former")).toBe(true);
    expect(await catalog.isPlanPrice("pri_other")).toBe(false);
  });

  it("reads Paddle once while the cache is warm, and again once it has expired", async () => {
    vi.useFakeTimers();
    const paddle = makePaddle();
    const catalog = makeCatalog(paddle);

    await catalog.isPlanPrice("pri_plan");
    await catalog.isPlanPrice("pri_plan");
    expect(paddle.listPrices).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(TTL_MS + 1);
    await catalog.isPlanPrice("pri_plan");
    expect(paddle.listPrices).toHaveBeenCalledTimes(2);
  });

  it("refreshes a cached listing once before concluding a price is unknown", async () => {
    const paddle = makePaddle([]);
    const catalog = makeCatalog(paddle);

    await catalog.getCheckoutPriceId();
    paddle.listPrices.mockResolvedValue([planPrice]);

    expect(await catalog.isPlanPrice("pri_plan")).toBe(true);
    expect(paddle.listPrices).toHaveBeenCalledTimes(2);
  });

  it("does not refresh again when the listing it missed against was just fetched", async () => {
    const paddle = makePaddle();

    expect(await makeCatalog(paddle).isPlanPrice("pri_unknown")).toBe(false);
    expect(paddle.listPrices).toHaveBeenCalledTimes(1);
  });

  it("throws when the forced refresh fails, rather than calling the price unknown", async () => {
    const paddle = makePaddle();
    const catalog = makeCatalog(paddle);

    await catalog.isPlanPrice("pri_plan");
    paddle.listPrices.mockRejectedValue(new Error("paddle down"));

    await expect(catalog.isPlanPrice("pri_unknown")).rejects.toThrow("paddle down");
  });
});

describe("the process-wide plan price catalog", () => {
  it("holds no price while no product id is configured", async () => {
    expect(await planPriceCatalog.getCheckoutPriceId()).toBeUndefined();
    expect(await planPriceCatalog.isPlanPrice("pri_plan")).toBe(false);
  });
});
