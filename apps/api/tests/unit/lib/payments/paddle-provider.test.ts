import type { Customer } from "@paddle/paddle-node-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface FakeClient {
  customers: {
    create: ReturnType<typeof vi.fn>;
    get: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
  };
  addresses: { create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
  prices: { list: ReturnType<typeof vi.fn> };
  transactions: { create: ReturnType<typeof vi.fn>; list: ReturnType<typeof vi.fn> };
  adjustments: { create: ReturnType<typeof vi.fn> };
  subscriptions: {
    get: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    cancel: ReturnType<typeof vi.fn>;
    activate: ReturnType<typeof vi.fn>;
  };
  webhooks: { unmarshal: ReturnType<typeof vi.fn> };
  customerPortalSessions: { create: ReturnType<typeof vi.fn> };
}

const { mockClient, mockEnv, paddleCtor } = vi.hoisted(() => {
  const client: FakeClient = {
    customers: { create: vi.fn(), get: vi.fn(), update: vi.fn(), list: vi.fn() },
    addresses: { create: vi.fn(), update: vi.fn() },
    prices: { list: vi.fn() },
    transactions: { create: vi.fn(), list: vi.fn() },
    adjustments: { create: vi.fn() },
    subscriptions: { get: vi.fn(), update: vi.fn(), cancel: vi.fn(), activate: vi.fn() },
    webhooks: { unmarshal: vi.fn() },
    customerPortalSessions: { create: vi.fn() },
  };
  return {
    mockClient: client,
    mockEnv: {
      PADDLE_API_KEY: "pdl-env-key" as string | undefined,
      PADDLE_ENVIRONMENT: "sandbox" as "sandbox" | "production",
      PADDLE_TEAM_PLAN_PRODUCT_ID: "pro_plans" as string | undefined,
    },
    paddleCtor: vi.fn(),
  };
});

vi.mock("../../../../src/env.js", () => ({ env: mockEnv }));

vi.mock("@paddle/paddle-node-sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@paddle/paddle-node-sdk")>();
  return {
    ...actual,
    Paddle: class {
      public customers = mockClient.customers;
      public addresses = mockClient.addresses;
      public prices = mockClient.prices;
      public transactions = mockClient.transactions;
      public adjustments = mockClient.adjustments;
      public subscriptions = mockClient.subscriptions;
      public webhooks = mockClient.webhooks;
      public customerPortalSessions = mockClient.customerPortalSessions;
      public constructor(apiKey: string, options: unknown) {
        paddleCtor(apiKey, options);
      }
    },
  };
});

const { ApiError, Environment } = await import("@paddle/paddle-node-sdk");
const { PaddleProvider, PaddleProviderError } =
  await import("../../../../src/lib/payments/paddle-provider.js");

function makeProvider() {
  return new PaddleProvider("pdl-test-key", "sandbox");
}

function asyncIterable<T>(items: T[]): AsyncIterable<T> {
  return {
    async *[Symbol.asyncIterator]() {
      for (const item of items) {
        yield item;
      }
    },
  };
}

interface ApiErrorOverrides {
  code?: string;
  type?: string;
  detail?: string;
  retryAfter?: number | null;
}

function makeApiError(overrides: ApiErrorOverrides) {
  return new ApiError(
    {
      type: overrides.type ?? "request",
      code: overrides.code ?? "bad_request",
      detail: overrides.detail ?? "boom",
      documentation_url: "https://developer.paddle.com",
    },
    overrides.retryAfter ?? null,
  );
}

const address = {
  countryCode: "US",
  firstLine: "1 Market St",
  secondLine: null,
  city: "San Francisco",
  region: null,
  postalCode: "94105",
};

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("PaddleProvider.isConfigured", () => {
  it("is true when an API key is provided and constructs the SDK once", () => {
    const provider = makeProvider();

    expect(provider.isConfigured()).toBe(true);
    expect(paddleCtor).toHaveBeenCalledWith("pdl-test-key", {
      environment: Environment.sandbox,
    });
  });

  it("is false and never constructs the SDK when no API key is provided", () => {
    paddleCtor.mockClear();
    const provider = new PaddleProvider(undefined, "sandbox");

    expect(provider.isConfigured()).toBe(false);
    expect(paddleCtor).not.toHaveBeenCalled();
  });
});

describe("PaddleProvider environment", () => {
  it("passes the production environment enum through to the SDK", () => {
    new PaddleProvider("pdl-test-key", "production");

    expect(paddleCtor).toHaveBeenCalledWith("pdl-test-key", {
      environment: Environment.production,
    });
  });
});

describe("PaddleProvider.createCustomer", () => {
  it("creates the customer and returns its id", async () => {
    const customer: Pick<Customer, "id"> = { id: "ctm_123" };
    mockClient.customers.create.mockResolvedValueOnce(customer);

    const id = await makeProvider().createCustomer("buyer@example.com", "Buyer");

    expect(id).toBe("ctm_123");
    expect(mockClient.customers.create).toHaveBeenCalledWith({
      email: "buyer@example.com",
      name: "Buyer",
    });
  });

  it("maps a customer_already_exists conflict to a conflict provider error", async () => {
    mockClient.customers.create.mockRejectedValueOnce(
      makeApiError({ type: "request", code: "customer_already_exists" }),
    );

    await expect(makeProvider().createCustomer("buyer@example.com", "Buyer")).rejects.toMatchObject(
      {
        name: "PaddleProviderError",
        kind: "conflict",
      },
    );
  });
});

describe("PaddleProvider.getCustomer", () => {
  it("returns the customer id and email", async () => {
    mockClient.customers.get.mockResolvedValueOnce({ id: "ctm_1", email: "buyer@example.com" });

    const result = await makeProvider().getCustomer("ctm_1");

    expect(mockClient.customers.get).toHaveBeenCalledWith("ctm_1");
    expect(result).toEqual({ id: "ctm_1", email: "buyer@example.com" });
  });

  it("returns null when the customer no longer exists", async () => {
    mockClient.customers.get.mockRejectedValueOnce(
      makeApiError({ type: "request", code: "entity_not_found" }),
    );

    expect(await makeProvider().getCustomer("ctm_missing")).toBeNull();
  });

  it("wraps other SDK failures as a provider error", async () => {
    mockClient.customers.get.mockRejectedValueOnce(
      makeApiError({ type: "service", code: "internal_error" }),
    );

    await expect(makeProvider().getCustomer("ctm_1")).rejects.toMatchObject({
      kind: "unavailable",
    });
  });
});

describe("PaddleProvider.updateCustomer", () => {
  it("patches the customer email", async () => {
    mockClient.customers.update.mockResolvedValueOnce({ id: "ctm_1", email: "new@example.com" });

    await makeProvider().updateCustomer("ctm_1", { email: "new@example.com" });

    expect(mockClient.customers.update).toHaveBeenCalledWith("ctm_1", { email: "new@example.com" });
  });

  it("wraps an SDK failure as a provider error", async () => {
    mockClient.customers.update.mockRejectedValueOnce(
      makeApiError({ type: "request", code: "bad_request" }),
    );

    await expect(
      makeProvider().updateCustomer("ctm_1", { email: "new@example.com" }),
    ).rejects.toMatchObject({ kind: "failed" });
  });
});

describe("PaddleProvider.findCustomerByEmail", () => {
  it("returns the first exact case-insensitive email match", async () => {
    mockClient.customers.list.mockReturnValueOnce(
      asyncIterable([{ id: "ctm_1", email: "Buyer@Example.com" }]),
    );

    const result = await makeProvider().findCustomerByEmail("buyer@example.com");

    expect(mockClient.customers.list).toHaveBeenCalledWith({ email: ["buyer@example.com"] });
    expect(result).toEqual({ id: "ctm_1", email: "Buyer@Example.com" });
  });

  it("returns null when no customer matches the email", async () => {
    mockClient.customers.list.mockReturnValueOnce(asyncIterable([]));

    expect(await makeProvider().findCustomerByEmail("nobody@example.com")).toBeNull();
  });

  it("skips a listed customer whose email does not exactly match and returns null", async () => {
    mockClient.customers.list.mockReturnValueOnce(
      asyncIterable([{ id: "ctm_other", email: "someone-else@example.com" }]),
    );

    expect(await makeProvider().findCustomerByEmail("buyer@example.com")).toBeNull();
  });

  it("wraps an iteration failure as a provider error", async () => {
    mockClient.customers.list.mockReturnValueOnce({
      [Symbol.asyncIterator]() {
        return {
          next() {
            return Promise.reject(makeApiError({ type: "service", code: "internal_error" }));
          },
        };
      },
    });

    await expect(makeProvider().findCustomerByEmail("buyer@example.com")).rejects.toMatchObject({
      kind: "unavailable",
    });
  });
});

describe("PaddleProvider.createAddress", () => {
  it("creates the address with the camelCase SDK body and returns its id", async () => {
    mockClient.addresses.create.mockResolvedValueOnce({ id: "add_1" });

    const id = await makeProvider().createAddress("ctm_1", {
      countryCode: "US",
      firstLine: "1 Market St",
      secondLine: "Suite 5",
      city: "San Francisco",
      region: "CA",
      postalCode: "94105",
    });

    expect(id).toBe("add_1");
    expect(mockClient.addresses.create).toHaveBeenCalledWith("ctm_1", {
      countryCode: "US",
      firstLine: "1 Market St",
      secondLine: "Suite 5",
      city: "San Francisco",
      region: "CA",
      postalCode: "94105",
    });
  });

  it("omits the optional secondLine and region when they are null", async () => {
    mockClient.addresses.create.mockResolvedValueOnce({ id: "add_1" });

    await makeProvider().createAddress("ctm_1", address);

    expect(mockClient.addresses.create).toHaveBeenCalledWith("ctm_1", {
      countryCode: "US",
      firstLine: "1 Market St",
      city: "San Francisco",
      postalCode: "94105",
    });
  });

  it("rejects an unsupported country code with a failed error", async () => {
    await expect(
      makeProvider().createAddress("ctm_1", { ...address, countryCode: "ZZ" }),
    ).rejects.toMatchObject({ name: "PaddleProviderError", kind: "failed" });
    expect(mockClient.addresses.create).not.toHaveBeenCalled();
  });
});

describe("PaddleProvider.updateAddress", () => {
  it("updates the address and returns its id", async () => {
    mockClient.addresses.update.mockResolvedValueOnce({ id: "add_1" });

    const id = await makeProvider().updateAddress("ctm_1", "add_1", address);

    expect(id).toBe("add_1");
    expect(mockClient.addresses.update).toHaveBeenCalledWith(
      "ctm_1",
      "add_1",
      expect.objectContaining({ countryCode: "US", firstLine: "1 Market St" }),
    );
  });

  it("wraps an SDK failure as a provider error", async () => {
    mockClient.addresses.update.mockRejectedValueOnce(
      makeApiError({ type: "request", code: "bad_request" }),
    );

    await expect(makeProvider().updateAddress("ctm_1", "add_1", address)).rejects.toMatchObject({
      kind: "failed",
    });
  });
});

describe("PaddleProvider.listRecurringPrices", () => {
  interface PeriodOverrides {
    interval: string;
    frequency: number;
  }

  interface TrialPeriodOverrides extends PeriodOverrides {
    requiresPaymentMethod: boolean;
  }

  interface QuantityOverrides {
    minimum: number;
    maximum: number;
  }

  interface PriceOverrides {
    id?: string;
    customData?: unknown;
    amount?: string;
    currencyCode?: string;
    billingCycle?: PeriodOverrides | null;
    trialPeriod?: TrialPeriodOverrides | null;
    quantity?: QuantityOverrides;
  }

  function price(overrides: PriceOverrides) {
    return {
      id: overrides.id ?? "pri_team",
      customData:
        overrides.customData === undefined ? { lookup_key: "team_month" } : overrides.customData,
      unitPrice: {
        amount: overrides.amount ?? "9900",
        currencyCode: overrides.currencyCode ?? "USD",
      },
      billingCycle:
        overrides.billingCycle === undefined
          ? { interval: "month", frequency: 1 }
          : overrides.billingCycle,
      trialPeriod: overrides.trialPeriod ?? null,
      quantity: overrides.quantity ?? { minimum: 1, maximum: 1 },
    };
  }

  it("lists only the product's active recurring prices and summarises each one", async () => {
    mockClient.prices.list.mockReturnValueOnce(
      asyncIterable([
        price({}),
        price({
          id: "pri_business",
          customData: { lookup_key: "business_month" },
          amount: "24900",
        }),
      ]),
    );

    const prices = await makeProvider().listRecurringPrices("pro_plans");

    expect(mockClient.prices.list).toHaveBeenCalledWith({
      productId: ["pro_plans"],
      status: ["active"],
      recurring: true,
    });
    expect(prices).toEqual([
      {
        id: "pri_team",
        lookupKey: "team_month",
        amountMinor: 9900,
        currency: "USD",
        billingCycle: { interval: "month", frequency: 1 },
        trialPeriod: null,
        requiresPaymentMethod: false,
        quantityMinimum: 1,
        quantityMaximum: 1,
      },
      {
        id: "pri_business",
        lookupKey: "business_month",
        amountMinor: 24900,
        currency: "USD",
        billingCycle: { interval: "month", frequency: 1 },
        trialPeriod: null,
        requiresPaymentMethod: false,
        quantityMinimum: 1,
        quantityMaximum: 1,
      },
    ]);
  });

  it("skips a price carrying no usable lookup_key in its custom data", async () => {
    mockClient.prices.list.mockReturnValueOnce(
      asyncIterable([
        price({ customData: null }),
        price({ id: "pri_blank", customData: { lookup_key: "" } }),
        price({ id: "pri_other_shape", customData: { plan: "team" } }),
      ]),
    );

    expect(await makeProvider().listRecurringPrices("pro_plans")).toEqual([]);
  });

  it("preserves Paddle's billing cycle, trial, payment-method flag and quantity bounds", async () => {
    mockClient.prices.list.mockReturnValueOnce(
      asyncIterable([
        price({
          id: "pri_team_trial",
          customData: { lookup_key: "team_month_trial" },
          billingCycle: { interval: "year", frequency: 1 },
          trialPeriod: { interval: "day", frequency: 7, requiresPaymentMethod: true },
          quantity: { minimum: 1, maximum: 100 },
        }),
      ]),
    );

    expect(await makeProvider().listRecurringPrices("pro_plans")).toEqual([
      {
        id: "pri_team_trial",
        lookupKey: "team_month_trial",
        amountMinor: 9900,
        currency: "USD",
        billingCycle: { interval: "year", frequency: 1 },
        trialPeriod: { interval: "day", frequency: 7 },
        requiresPaymentMethod: true,
        quantityMinimum: 1,
        quantityMaximum: 100,
      },
    ]);
  });

  it("reads a one-time price as having no billing cycle", async () => {
    mockClient.prices.list.mockReturnValueOnce(asyncIterable([price({ billingCycle: null })]));

    expect(await makeProvider().listRecurringPrices("pro_plans")).toMatchObject([
      { id: "pri_team", billingCycle: null },
    ]);
  });

  it("skips a price whose amount is not a readable number", async () => {
    mockClient.prices.list.mockReturnValueOnce(asyncIterable([price({ amount: "not-a-number" })]));

    expect(await makeProvider().listRecurringPrices("pro_plans")).toEqual([]);
  });

  it("wraps an iteration failure as a provider error", async () => {
    mockClient.prices.list.mockReturnValueOnce({
      [Symbol.asyncIterator]() {
        return {
          next() {
            return Promise.reject(makeApiError({ type: "service", code: "internal_error" }));
          },
        };
      },
    });

    await expect(makeProvider().listRecurringPrices("pro_plans")).rejects.toMatchObject({
      name: "PaddleProviderError",
      kind: "unavailable",
    });
  });

  it("throws unconfigured before touching the SDK when no API key is set", async () => {
    await expect(
      new PaddleProvider(undefined, "sandbox").listRecurringPrices("pro_plans"),
    ).rejects.toMatchObject({ name: "PaddleProviderError", kind: "unconfigured" });
    expect(mockClient.prices.list).not.toHaveBeenCalled();
  });
});

describe("PaddleProvider.createSubscriptionTransaction", () => {
  const checkoutInput = {
    customerId: "ctm_1",
    addressId: "add_1",
    teamId: "t_1",
    priceId: "pri_team_trial",
  };

  it("creates a one-item transaction at quantity 1 carrying the team_plan custom data", async () => {
    mockClient.transactions.create.mockResolvedValueOnce({ id: "txn_sub_1" });

    const id = await makeProvider().createSubscriptionTransaction(checkoutInput);

    expect(id).toBe("txn_sub_1");
    expect(mockClient.transactions.create).toHaveBeenCalledWith({
      customerId: "ctm_1",
      addressId: "add_1",
      customData: { kind: "team_plan", teamId: "t_1" },
      items: [{ priceId: "pri_team_trial", quantity: 1 }],
    });
  });

  it("wraps an SDK failure as a provider error", async () => {
    mockClient.transactions.create.mockRejectedValueOnce(makeApiError({ type: "service" }));

    await expect(makeProvider().createSubscriptionTransaction(checkoutInput)).rejects.toMatchObject(
      {
        name: "PaddleProviderError",
        kind: "unavailable",
      },
    );
  });
});

describe("PaddleProvider.getSubscription", () => {
  it("summarises the persisted fields including a scheduled change", async () => {
    mockClient.subscriptions.get.mockResolvedValueOnce({
      id: "sub_1",
      customerId: "ctm_buyer",
      status: "active",
      items: [{ quantity: 1, price: { id: "pri_team" } }],
      currentBillingPeriod: {
        startsAt: "2026-07-01T00:00:00.000Z",
        endsAt: "2026-08-01T00:00:00.000Z",
      },
      scheduledChange: {
        action: "cancel",
        effectiveAt: "2026-08-01T00:00:00.000Z",
        resumeAt: null,
      },
    });

    const summary = await makeProvider().getSubscription("sub_1");

    expect(mockClient.subscriptions.get).toHaveBeenCalledWith("sub_1");
    expect(summary).toEqual({
      customerId: "ctm_buyer",
      status: "active",
      priceId: "pri_team",
      currentPeriodStart: new Date("2026-07-01T00:00:00.000Z"),
      currentPeriodEnd: new Date("2026-08-01T00:00:00.000Z"),
      scheduledChange: { effectiveAt: new Date("2026-08-01T00:00:00.000Z") },
    });
  });

  it("returns null when the subscription no longer exists", async () => {
    mockClient.subscriptions.get.mockRejectedValueOnce(
      makeApiError({ type: "request", code: "entity_not_found" }),
    );

    expect(await makeProvider().getSubscription("sub_missing")).toBeNull();
  });

  it("wraps other SDK failures as a provider error", async () => {
    mockClient.subscriptions.get.mockRejectedValueOnce(
      makeApiError({ type: "service", code: "internal_error" }),
    );

    await expect(makeProvider().getSubscription("sub_1")).rejects.toMatchObject({
      kind: "unavailable",
    });
  });
});

describe("PaddleProvider.updateSubscription", () => {
  const updateInput = {
    priceId: "pri_business",
    prorationBillingMode: "prorated_immediately" as const,
  };

  it("swaps the one item to the price at quantity 1 with the caller's proration mode", async () => {
    mockClient.subscriptions.update.mockResolvedValueOnce({
      id: "sub_1",
      customerId: "ctm_buyer",
      status: "active",
      items: [{ quantity: 1, price: { id: "pri_business" } }],
      currentBillingPeriod: {
        startsAt: "2026-07-01T00:00:00.000Z",
        endsAt: "2026-08-01T00:00:00.000Z",
      },
      scheduledChange: null,
    });

    const summary = await makeProvider().updateSubscription("sub_1", updateInput);

    expect(mockClient.subscriptions.update).toHaveBeenCalledWith("sub_1", {
      items: [{ priceId: "pri_business", quantity: 1 }],
      prorationBillingMode: "prorated_immediately",
    });
    expect(summary).toEqual({
      customerId: "ctm_buyer",
      status: "active",
      priceId: "pri_business",
      currentPeriodStart: new Date("2026-07-01T00:00:00.000Z"),
      currentPeriodEnd: new Date("2026-08-01T00:00:00.000Z"),
      scheduledChange: null,
    });
  });

  it("wraps an SDK failure as a provider error", async () => {
    mockClient.subscriptions.update.mockRejectedValueOnce(
      makeApiError({ type: "request", code: "bad_request" }),
    );

    await expect(makeProvider().updateSubscription("sub_1", updateInput)).rejects.toMatchObject({
      kind: "failed",
    });
  });

  it("maps Paddle's declined prorated charge to payment_declined, not a generic failure", async () => {
    mockClient.subscriptions.update.mockRejectedValueOnce(
      makeApiError({
        type: "request_error",
        code: "subscription_payment_declined",
        detail: "Payment declined.",
      }),
    );

    await expect(makeProvider().updateSubscription("sub_1", updateInput)).rejects.toMatchObject({
      name: "PaddleProviderError",
      kind: "payment_declined",
      message: "Payment declined.",
    });
  });

  it("keeps any other Paddle request_error a generic failure", async () => {
    mockClient.subscriptions.update.mockRejectedValueOnce(
      makeApiError({ type: "request_error", code: "subscription_locked_pending_changes" }),
    );

    await expect(makeProvider().updateSubscription("sub_1", updateInput)).rejects.toMatchObject({
      kind: "failed",
    });
  });
});

describe("PaddleProvider.cancelSubscription", () => {
  it("schedules the cancel for the next billing period", async () => {
    mockClient.subscriptions.cancel.mockResolvedValueOnce({
      id: "sub_1",
      status: "active",
      items: [{ quantity: 1, price: { id: "pri_team" } }],
      currentBillingPeriod: {
        startsAt: "2026-07-01T00:00:00.000Z",
        endsAt: "2026-08-01T00:00:00.000Z",
      },
      scheduledChange: {
        action: "cancel",
        effectiveAt: "2026-08-01T00:00:00.000Z",
        resumeAt: null,
      },
    });

    const summary = await makeProvider().cancelSubscription("sub_1");

    expect(mockClient.subscriptions.cancel).toHaveBeenCalledWith("sub_1", {
      effectiveFrom: "next_billing_period",
    });
    expect(summary.scheduledChange).toEqual({
      effectiveAt: new Date("2026-08-01T00:00:00.000Z"),
    });
  });

  it("wraps an SDK failure as a provider error", async () => {
    mockClient.subscriptions.cancel.mockRejectedValueOnce(
      makeApiError({ type: "request", code: "subscription_update_when_canceled" }),
    );

    await expect(makeProvider().cancelSubscription("sub_1")).rejects.toMatchObject({
      kind: "failed",
    });
  });
});

describe("PaddleProvider.activateSubscription", () => {
  it("ends the trial through Paddle's activate operation and returns the restarted period", async () => {
    mockClient.subscriptions.activate.mockResolvedValueOnce({
      id: "sub_1",
      customerId: "ctm_buyer",
      status: "active",
      items: [{ quantity: 1, price: { id: "pri_team_trial" } }],
      currentBillingPeriod: {
        startsAt: "2026-07-03T00:00:00.000Z",
        endsAt: "2026-08-03T00:00:00.000Z",
      },
      scheduledChange: null,
    });

    const summary = await makeProvider().activateSubscription("sub_1");

    expect(mockClient.subscriptions.activate).toHaveBeenCalledExactlyOnceWith("sub_1");
    expect(summary).toEqual({
      customerId: "ctm_buyer",
      status: "active",
      priceId: "pri_team_trial",
      currentPeriodStart: new Date("2026-07-03T00:00:00.000Z"),
      currentPeriodEnd: new Date("2026-08-03T00:00:00.000Z"),
      scheduledChange: null,
    });
  });

  it("wraps an SDK failure as a provider error", async () => {
    mockClient.subscriptions.activate.mockRejectedValueOnce(
      makeApiError({ type: "request", code: "subscription_is_not_trialing" }),
    );

    await expect(makeProvider().activateSubscription("sub_1")).rejects.toMatchObject({
      kind: "failed",
    });
  });
});

describe("PaddleProvider.cancelSubscriptionImmediately", () => {
  it("ends the subscription now rather than at the next billing period", async () => {
    mockClient.subscriptions.cancel.mockResolvedValueOnce({
      id: "sub_1",
      customerId: "ctm_buyer",
      status: "canceled",
      items: [{ quantity: 1, price: { id: "pri_team" } }],
      currentBillingPeriod: {
        startsAt: "2026-07-01T00:00:00.000Z",
        endsAt: "2026-08-01T00:00:00.000Z",
      },
      scheduledChange: null,
    });

    const summary = await makeProvider().cancelSubscriptionImmediately("sub_1");

    expect(mockClient.subscriptions.cancel).toHaveBeenCalledWith("sub_1", {
      effectiveFrom: "immediately",
    });
    expect(summary.customerId).toBe("ctm_buyer");
    expect(summary.scheduledChange).toBeNull();
  });

  it("wraps an SDK failure as a provider error", async () => {
    mockClient.subscriptions.cancel.mockRejectedValueOnce(
      makeApiError({ type: "request", code: "subscription_update_when_canceled" }),
    );

    await expect(makeProvider().cancelSubscriptionImmediately("sub_1")).rejects.toMatchObject({
      kind: "failed",
    });
  });
});

describe("PaddleProvider.listPaidTransactions", () => {
  it("lists the subscription's paid and completed transactions with what each charged", async () => {
    mockClient.transactions.list.mockReturnValueOnce(
      asyncIterable([
        { id: "txn_trial", status: "completed", details: { totals: { grandTotal: "0" } } },
        { id: "txn_paid", status: "paid", details: { totals: { grandTotal: "2900" } } },
      ]),
    );

    const summaries = await makeProvider().listPaidTransactions("sub_1");

    expect(mockClient.transactions.list).toHaveBeenCalledWith({
      subscriptionId: ["sub_1"],
      status: ["paid", "completed"],
    });
    expect(summaries).toEqual([
      { id: "txn_trial", status: "completed", charged: false },
      { id: "txn_paid", status: "paid", charged: true },
    ]);
  });

  it("takes a transaction without totals as charged, so its refund is tried rather than skipped", async () => {
    mockClient.transactions.list.mockReturnValueOnce(
      asyncIterable([{ id: "txn_1", status: "completed", details: null }]),
    );

    expect(await makeProvider().listPaidTransactions("sub_1")).toEqual([
      { id: "txn_1", status: "completed", charged: true },
    ]);
  });

  it("returns an empty list when the subscription has no paid transactions", async () => {
    mockClient.transactions.list.mockReturnValueOnce(asyncIterable([]));

    expect(await makeProvider().listPaidTransactions("sub_1")).toEqual([]);
  });

  it("wraps an iteration failure as a provider error", async () => {
    mockClient.transactions.list.mockReturnValueOnce({
      [Symbol.asyncIterator]() {
        return {
          next() {
            return Promise.reject(makeApiError({ type: "service", code: "internal_error" }));
          },
        };
      },
    });

    await expect(makeProvider().listPaidTransactions("sub_1")).rejects.toMatchObject({
      kind: "unavailable",
    });
  });

  it("throws unconfigured before touching the SDK when no API key is set", async () => {
    await expect(
      new PaddleProvider(undefined, "sandbox").listPaidTransactions("sub_1"),
    ).rejects.toMatchObject({ name: "PaddleProviderError", kind: "unconfigured" });
    expect(mockClient.transactions.list).not.toHaveBeenCalled();
  });
});

describe("PaddleProvider.refundTransaction", () => {
  it("refunds the transaction in full with the reason", async () => {
    mockClient.adjustments.create.mockResolvedValueOnce({ id: "adj_1" });

    await makeProvider().refundTransaction("txn_1", "Duplicate subscription");

    expect(mockClient.adjustments.create).toHaveBeenCalledExactlyOnceWith({
      action: "refund",
      type: "full",
      transactionId: "txn_1",
      reason: "Duplicate subscription",
    });
  });

  it("wraps an SDK failure as a provider error", async () => {
    mockClient.adjustments.create.mockRejectedValueOnce(
      makeApiError({ type: "request", code: "transaction_not_refundable" }),
    );

    await expect(makeProvider().refundTransaction("txn_1", "reason")).rejects.toMatchObject({
      kind: "failed",
    });
  });

  it("throws unconfigured before touching the SDK when no API key is set", async () => {
    await expect(
      new PaddleProvider(undefined, "sandbox").refundTransaction("txn_1", "reason"),
    ).rejects.toMatchObject({ name: "PaddleProviderError", kind: "unconfigured" });
    expect(mockClient.adjustments.create).not.toHaveBeenCalled();
  });
});

describe("PaddleProvider.removeScheduledChange", () => {
  it("clears the scheduled change and names no price for a subscription without items or a period", async () => {
    mockClient.subscriptions.update.mockResolvedValueOnce({
      id: "sub_1",
      customerId: "ctm_buyer",
      status: "canceled",
      items: [],
      currentBillingPeriod: null,
      scheduledChange: null,
    });

    const summary = await makeProvider().removeScheduledChange("sub_1");

    expect(mockClient.subscriptions.update).toHaveBeenCalledWith("sub_1", {
      scheduledChange: null,
    });
    expect(summary).toEqual({
      customerId: "ctm_buyer",
      status: "canceled",
      priceId: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      scheduledChange: null,
    });
  });

  it("wraps an SDK failure as a provider error", async () => {
    mockClient.subscriptions.update.mockRejectedValueOnce(
      makeApiError({ type: "service", code: "internal_error" }),
    );

    await expect(makeProvider().removeScheduledChange("sub_1")).rejects.toMatchObject({
      kind: "unavailable",
    });
  });

  it("throws unconfigured before touching the SDK when no API key is set", async () => {
    await expect(
      new PaddleProvider(undefined, "sandbox").removeScheduledChange("sub_1"),
    ).rejects.toMatchObject({ name: "PaddleProviderError", kind: "unconfigured" });
    expect(mockClient.subscriptions.update).not.toHaveBeenCalled();
  });
});

describe("PaddleProvider.verifyAndParseWebhook", () => {
  it("delegates to the SDK webhooks.unmarshal", async () => {
    const parsed = { eventType: "transaction.completed", eventId: "evt_1", data: {} };
    mockClient.webhooks.unmarshal.mockResolvedValueOnce(parsed);

    const result = await makeProvider().verifyAndParseWebhook("{raw}", "whsec", "ts=1;h1=ok");

    expect(result).toBe(parsed);
    expect(mockClient.webhooks.unmarshal).toHaveBeenCalledWith("{raw}", "whsec", "ts=1;h1=ok");
  });

  it("throws unconfigured before touching the SDK when no API key is set", async () => {
    await expect(
      new PaddleProvider(undefined, "sandbox").verifyAndParseWebhook("{raw}", "whsec", "sig"),
    ).rejects.toMatchObject({ name: "PaddleProviderError", kind: "unconfigured" });
  });
});

describe("PaddleProvider error mapping", () => {
  it("throws unconfigured when no API key is set", async () => {
    await expect(
      new PaddleProvider(undefined, "sandbox").createCustomer("x@y.test", "Automark"),
    ).rejects.toMatchObject({ name: "PaddleProviderError", kind: "unconfigured" });
    expect(mockClient.customers.create).not.toHaveBeenCalled();
  });

  it("maps a rate-limited ApiError (retryAfter) to rate_limited", async () => {
    mockClient.customers.create.mockRejectedValueOnce(
      makeApiError({ code: "too_many_requests", retryAfter: 30 }),
    );

    await expect(makeProvider().createCustomer("x@y.test", "Automark")).rejects.toMatchObject({
      kind: "rate_limited",
    });
  });

  it("maps a service-type ApiError to unavailable", async () => {
    mockClient.customers.create.mockRejectedValueOnce(
      makeApiError({ type: "service", code: "internal_error" }),
    );

    await expect(makeProvider().createCustomer("x@y.test", "Automark")).rejects.toMatchObject({
      kind: "unavailable",
    });
  });

  it("maps a request-type ApiError to failed", async () => {
    mockClient.customers.create.mockRejectedValueOnce(
      makeApiError({ type: "request", code: "bad_request" }),
    );

    await expect(makeProvider().createCustomer("x@y.test", "Automark")).rejects.toMatchObject({
      kind: "failed",
    });
  });

  it("maps a TimeoutError to timeout", async () => {
    const timeout = new Error("timed out");
    timeout.name = "TimeoutError";
    mockClient.customers.create.mockRejectedValueOnce(timeout);

    await expect(makeProvider().createCustomer("x@y.test", "Automark")).rejects.toMatchObject({
      kind: "timeout",
      message: "timed out",
    });
  });

  it("maps a generic network Error to unavailable carrying the message", async () => {
    mockClient.customers.create.mockRejectedValueOnce(new Error("connection reset"));

    await expect(makeProvider().createCustomer("x@y.test", "Automark")).rejects.toMatchObject({
      kind: "unavailable",
      message: "connection reset",
    });
  });

  it("maps a non-Error rejection to a generic unavailable error", async () => {
    mockClient.customers.create.mockRejectedValueOnce("string failure");

    await expect(makeProvider().createCustomer("x@y.test", "Automark")).rejects.toMatchObject({
      kind: "unavailable",
      message: "request failed",
    });
  });

  it("passes an existing PaddleProviderError through unchanged", async () => {
    const original = new PaddleProviderError("rate_limited", "too many");
    mockClient.customers.create.mockRejectedValueOnce(original);

    await expect(makeProvider().createCustomer("x@y.test", "Automark")).rejects.toBe(original);
  });
});

describe("PaddleProviderError", () => {
  it("carries the kind and message and is an Error", () => {
    const err = new PaddleProviderError("rate_limited", "too many");

    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe("PaddleProviderError");
    expect(err.kind).toBe("rate_limited");
    expect(err.message).toBe("too many");
  });
});

describe("PaddleProvider.createCustomerPortalSession", () => {
  it("creates an account-wide portal session when no subscription is asked for", async () => {
    mockClient.customerPortalSessions.create.mockResolvedValueOnce({
      urls: { general: { overview: "https://portal.example/overview" }, subscriptions: [] },
    });

    const session = await makeProvider().createCustomerPortalSession("ctm_1", []);

    expect(mockClient.customerPortalSessions.create).toHaveBeenCalledWith("ctm_1", []);
    expect(session).toEqual({ overview: "https://portal.example/overview", subscriptions: [] });
  });

  it("returns the per-subscription deep links for the ids it was asked for", async () => {
    mockClient.customerPortalSessions.create.mockResolvedValueOnce({
      urls: {
        general: { overview: "https://portal.example/overview" },
        subscriptions: [
          {
            id: "sub_1",
            cancelSubscription: "https://portal.example/sub_1/cancel",
            updateSubscriptionPaymentMethod: "https://portal.example/sub_1/card",
          },
        ],
      },
    });

    const session = await makeProvider().createCustomerPortalSession("ctm_1", ["sub_1"]);

    expect(mockClient.customerPortalSessions.create).toHaveBeenCalledWith("ctm_1", ["sub_1"]);
    expect(session).toEqual({
      overview: "https://portal.example/overview",
      subscriptions: [
        { id: "sub_1", updateSubscriptionPaymentMethod: "https://portal.example/sub_1/card" },
      ],
    });
  });

  it("maps a Paddle API error into a PaddleProviderError", async () => {
    mockClient.customerPortalSessions.create.mockRejectedValueOnce(
      makeApiError({ code: "internal_error", type: "api" }),
    );

    await expect(makeProvider().createCustomerPortalSession("ctm_1", [])).rejects.toMatchObject({
      name: "PaddleProviderError",
    });
  });

  it("throws unconfigured before touching the SDK when no API key is set", async () => {
    await expect(
      new PaddleProvider(undefined, "sandbox").createCustomerPortalSession("ctm_1", []),
    ).rejects.toMatchObject({ name: "PaddleProviderError", kind: "unconfigured" });
    expect(mockClient.customerPortalSessions.create).not.toHaveBeenCalled();
  });
});
