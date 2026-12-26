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
  transactions: {
    create: ReturnType<typeof vi.fn>;
    get: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  adjustments: { create: ReturnType<typeof vi.fn> };
  subscriptions: {
    get: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    cancel: ReturnType<typeof vi.fn>;
  };
  webhooks: { unmarshal: ReturnType<typeof vi.fn> };
  customerPortalSessions: { create: ReturnType<typeof vi.fn> };
}

const { mockClient, mockEnv, paddleCtor } = vi.hoisted(() => {
  const client: FakeClient = {
    customers: { create: vi.fn(), get: vi.fn(), update: vi.fn(), list: vi.fn() },
    addresses: { create: vi.fn(), update: vi.fn() },
    prices: { list: vi.fn() },
    transactions: { create: vi.fn(), get: vi.fn(), list: vi.fn(), update: vi.fn() },
    adjustments: { create: vi.fn() },
    subscriptions: { get: vi.fn(), list: vi.fn(), update: vi.fn(), cancel: vi.fn() },
    webhooks: { unmarshal: vi.fn() },
    customerPortalSessions: { create: vi.fn() },
  };
  return {
    mockClient: client,
    mockEnv: {
      PADDLE_API_KEY: "pdl-env-key" as string | undefined,
      PADDLE_ENVIRONMENT: "sandbox" as "sandbox" | "production",
      PADDLE_ORGANIZATION_PLAN_PRODUCT_ID: "pro_plans" as string | undefined,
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

  it("returns null when Paddle does not know the address", async () => {
    mockClient.addresses.update.mockRejectedValueOnce(
      makeApiError({ type: "request", code: "entity_not_found" }),
    );

    await expect(makeProvider().updateAddress("ctm_1", "add_1", address)).resolves.toBeNull();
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

describe("PaddleProvider.listPrices", () => {
  interface PeriodOverrides {
    interval: string;
    frequency: number;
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
    trialPeriod?: PeriodOverrides | null;
    quantity?: QuantityOverrides;
    unitPriceOverrides?: readonly unknown[];
  }

  function price(overrides: PriceOverrides) {
    return {
      id: overrides.id ?? "pri_organization",
      customData:
        overrides.customData === undefined
          ? { lookup_key: "organization_month" }
          : overrides.customData,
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
      unitPriceOverrides: overrides.unitPriceOverrides ?? [],
    };
  }

  it("lists only the product's active prices and summarises each one", async () => {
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

    const prices = await makeProvider().listPrices("pro_plans");

    expect(mockClient.prices.list).toHaveBeenCalledWith({
      productId: ["pro_plans"],
      status: ["active"],
    });
    expect(prices).toEqual([
      {
        id: "pri_organization",
        lookupKey: "organization_month",
        amountMinor: 9900,
        currency: "USD",
        billingCycle: { interval: "month", frequency: 1 },
        trialPeriod: null,
        quantityMinimum: 1,
        quantityMaximum: 1,
        countryPriceCount: 0,
      },
      {
        id: "pri_business",
        lookupKey: "business_month",
        amountMinor: 24900,
        currency: "USD",
        billingCycle: { interval: "month", frequency: 1 },
        trialPeriod: null,
        quantityMinimum: 1,
        quantityMaximum: 1,
        countryPriceCount: 0,
      },
    ]);
  });

  it("lists a price carrying no usable lookup_key in its custom data as keyless", async () => {
    mockClient.prices.list.mockReturnValueOnce(
      asyncIterable([
        price({ customData: null }),
        price({ id: "pri_blank", customData: { lookup_key: "" } }),
        price({ id: "pri_other_shape", customData: { plan: "team" } }),
      ]),
    );

    expect(await makeProvider().listPrices("pro_plans")).toMatchObject([
      { id: "pri_organization", lookupKey: null },
      { id: "pri_blank", lookupKey: null },
      { id: "pri_other_shape", lookupKey: null },
    ]);
  });

  it("preserves Paddle's billing cycle, trial period, quantity bounds and country prices", async () => {
    mockClient.prices.list.mockReturnValueOnce(
      asyncIterable([
        price({
          billingCycle: { interval: "year", frequency: 1 },
          trialPeriod: { interval: "day", frequency: 7 },
          quantity: { minimum: 1, maximum: 100 },
          unitPriceOverrides: [
            { countryCodes: ["DE"], unitPrice: { amount: "8900", currencyCode: "EUR" } },
          ],
        }),
      ]),
    );

    expect(await makeProvider().listPrices("pro_plans")).toEqual([
      {
        id: "pri_organization",
        lookupKey: "organization_month",
        amountMinor: 9900,
        currency: "USD",
        billingCycle: { interval: "year", frequency: 1 },
        trialPeriod: { interval: "day", frequency: 7 },
        quantityMinimum: 1,
        quantityMaximum: 100,
        countryPriceCount: 1,
      },
    ]);
  });

  it("reads a one-time price as having no billing cycle", async () => {
    mockClient.prices.list.mockReturnValueOnce(asyncIterable([price({ billingCycle: null })]));

    expect(await makeProvider().listPrices("pro_plans")).toMatchObject([
      { id: "pri_organization", billingCycle: null },
    ]);
  });

  it("reads an amount that is no number as one no plan can match", async () => {
    mockClient.prices.list.mockReturnValueOnce(asyncIterable([price({ amount: "not-a-number" })]));

    expect(await makeProvider().listPrices("pro_plans")).toMatchObject([
      { id: "pri_organization", amountMinor: Number.NaN },
    ]);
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

    await expect(makeProvider().listPrices("pro_plans")).rejects.toMatchObject({
      name: "PaddleProviderError",
      kind: "unavailable",
    });
  });

  it("throws unconfigured before touching the SDK when no API key is set", async () => {
    await expect(
      new PaddleProvider(undefined, "sandbox").listPrices("pro_plans"),
    ).rejects.toMatchObject({ name: "PaddleProviderError", kind: "unconfigured" });
    expect(mockClient.prices.list).not.toHaveBeenCalled();
  });
});

describe("PaddleProvider.createSubscriptionTransaction", () => {
  const checkoutInput = {
    customerId: "ctm_1",
    addressId: "add_1",
    organizationId: "t_1",
    priceId: "pri_organization",
  };

  it("creates a one-item transaction at quantity 1 carrying the organization_plan custom data", async () => {
    mockClient.transactions.create.mockResolvedValueOnce({ id: "txn_sub_1" });

    const id = await makeProvider().createSubscriptionTransaction(checkoutInput);

    expect(id).toBe("txn_sub_1");
    expect(mockClient.transactions.create).toHaveBeenCalledWith({
      customerId: "ctm_1",
      addressId: "add_1",
      customData: { kind: "organization_plan", organizationId: "t_1" },
      items: [{ priceId: "pri_organization", quantity: 1 }],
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

describe("PaddleProvider.hasOpenOrganizationSubscription", () => {
  const ORGANIZATION_ID = "0b0e7f0c-5d0b-4b0f-9a53-2f6f1b7f4c11";
  const OTHER_ORGANIZATION_ID = "7c9f2f5e-1a35-4c55-8a5e-0d6b8f0a9d22";

  it("finds the organization's open subscription behind the customer's other ones", async () => {
    mockClient.subscriptions.list.mockReturnValueOnce(
      asyncIterable([
        {
          status: "canceled",
          customData: { kind: "organization_plan", organizationId: ORGANIZATION_ID },
        },
        {
          status: "active",
          customData: { kind: "organization_plan", organizationId: OTHER_ORGANIZATION_ID },
        },
        {
          status: "past_due",
          customData: { kind: "organization_plan", organizationId: ORGANIZATION_ID },
        },
      ]),
    );

    expect(await makeProvider().hasOpenOrganizationSubscription("ctm_1", ORGANIZATION_ID)).toBe(
      true,
    );
    expect(mockClient.subscriptions.list).toHaveBeenCalledWith({ customerId: ["ctm_1"] });
  });

  it("finds none when each one has ended, pays for another organization or names no organization", async () => {
    mockClient.subscriptions.list.mockReturnValueOnce(
      asyncIterable([
        {
          status: "canceled",
          customData: { kind: "organization_plan", organizationId: ORGANIZATION_ID },
        },
        {
          status: "active",
          customData: { kind: "organization_plan", organizationId: OTHER_ORGANIZATION_ID },
        },
        { status: "active", customData: null },
      ]),
    );

    expect(await makeProvider().hasOpenOrganizationSubscription("ctm_1", ORGANIZATION_ID)).toBe(
      false,
    );
  });

  it("wraps an iteration failure as a provider error rather than finding none", async () => {
    mockClient.subscriptions.list.mockReturnValueOnce({
      [Symbol.asyncIterator]() {
        return {
          next() {
            return Promise.reject(makeApiError({ type: "service", code: "internal_error" }));
          },
        };
      },
    });

    await expect(
      makeProvider().hasOpenOrganizationSubscription("ctm_1", ORGANIZATION_ID),
    ).rejects.toMatchObject({
      name: "PaddleProviderError",
      kind: "unavailable",
    });
  });
});

describe("PaddleProvider.closeUnpaidOrganizationCheckouts", () => {
  const ORGANIZATION_ID = "0b0e7f0c-5d0b-4b0f-9a53-2f6f1b7f4c11";
  const OTHER_ORGANIZATION_ID = "7c9f2f5e-1a35-4c55-8a5e-0d6b8f0a9d22";
  const canceled = { status: "canceled" };

  function checkout(id: string, status: string, organizationId = ORGANIZATION_ID) {
    return { id, status, customData: { kind: "organization_plan", organizationId } };
  }

  function stubCheckouts(...checkouts: unknown[]): void {
    mockClient.transactions.list.mockReturnValueOnce(asyncIterable(checkouts));
  }

  it("cancels the organization's unpaid checkouts and leaves those of another organization or of none alone", async () => {
    stubCheckouts(
      checkout("txn_draft", "draft"),
      checkout("txn_other_organization", "ready", OTHER_ORGANIZATION_ID),
      { id: "txn_no_organization", status: "ready", customData: null },
      checkout("txn_ready", "ready"),
    );

    expect(await makeProvider().closeUnpaidOrganizationCheckouts("ctm_1", ORGANIZATION_ID)).toBe(
      "closed",
    );
    expect(mockClient.transactions.list).toHaveBeenCalledExactlyOnceWith({
      customerId: ["ctm_1"],
      origin: ["api"],
      status: ["draft", "ready", "paid"],
    });
    expect(mockClient.transactions.update.mock.calls).toEqual([
      ["txn_draft", canceled],
      ["txn_ready", canceled],
    ]);
  });

  it("never cancels a paid checkout, but cancels the unpaid one beside it", async () => {
    stubCheckouts(checkout("txn_paid", "paid"), checkout("txn_ready", "ready"));

    expect(await makeProvider().closeUnpaidOrganizationCheckouts("ctm_1", ORGANIZATION_ID)).toBe(
      "paid",
    );
    expect(mockClient.transactions.update.mock.calls).toEqual([["txn_ready", canceled]]);
  });

  it("tells a payment in progress apart from a paid one, and still cancels the next checkout", async () => {
    stubCheckouts(checkout("txn_paying", "ready"), checkout("txn_ready", "ready"));
    mockClient.transactions.update.mockRejectedValueOnce(
      makeApiError({ code: "transaction_immutable_while_processing_payment" }),
    );

    expect(await makeProvider().closeUnpaidOrganizationCheckouts("ctm_1", ORGANIZATION_ID)).toBe(
      "paying",
    );
    expect(mockClient.transactions.update).toHaveBeenLastCalledWith("txn_ready", canceled);
  });

  it("says paid when one checkout is paid and another is still being paid", async () => {
    stubCheckouts(checkout("txn_paid", "paid"), checkout("txn_paying", "ready"));
    mockClient.transactions.update.mockRejectedValueOnce(
      makeApiError({ code: "transaction_immutable_while_processing_payment" }),
    );

    expect(await makeProvider().closeUnpaidOrganizationCheckouts("ctm_1", ORGANIZATION_ID)).toBe(
      "paid",
    );
  });

  it.each([
    { status: "paid", state: "paid" },
    { status: "completed", state: "paid" },
    { status: "canceled", state: "closed" },
    { status: "ready", state: "paying" },
  ])(
    "answers $state when a refused cancel finds the checkout $status",
    async ({ status, state }) => {
      stubCheckouts(checkout("txn_raced", "ready"));
      mockClient.transactions.update.mockRejectedValueOnce(
        makeApiError({ code: "transaction_invalid_status_change" }),
      );
      mockClient.transactions.get.mockResolvedValueOnce(checkout("txn_raced", status));

      expect(await makeProvider().closeUnpaidOrganizationCheckouts("ctm_1", ORGANIZATION_ID)).toBe(
        state,
      );
      expect(mockClient.transactions.get).toHaveBeenCalledExactlyOnceWith("txn_raced");
    },
  );

  it.each([
    {
      call: "listing",
      fail: (err: Error) => {
        mockClient.transactions.list.mockReturnValueOnce({
          [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(err) }),
        });
      },
    },
    {
      call: "canceling",
      fail: (err: Error) => {
        stubCheckouts(checkout("txn_ready", "ready"));
        mockClient.transactions.update.mockRejectedValueOnce(err);
      },
    },
    {
      call: "reading a settled checkout again",
      fail: (err: Error) => {
        stubCheckouts(checkout("txn_ready", "ready"));
        mockClient.transactions.update.mockRejectedValueOnce(
          makeApiError({ code: "transaction_invalid_status_change" }),
        );
        mockClient.transactions.get.mockRejectedValueOnce(err);
      },
    },
  ])("wraps a failure while $call as a provider error", async ({ fail }) => {
    fail(makeApiError({ type: "service", code: "internal_error" }));

    await expect(
      makeProvider().closeUnpaidOrganizationCheckouts("ctm_1", ORGANIZATION_ID),
    ).rejects.toMatchObject({
      name: "PaddleProviderError",
      kind: "unavailable",
    });
  });
});

describe("PaddleProvider.getSubscription", () => {
  it("summarises the persisted fields including a scheduled change", async () => {
    mockClient.subscriptions.get.mockResolvedValueOnce({
      id: "sub_1",
      customerId: "ctm_buyer",
      status: "active",
      items: [{ quantity: 1, price: { id: "pri_organization" } }],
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
      priceId: "pri_organization",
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

describe("PaddleProvider.cancelSubscription", () => {
  it("schedules the cancel for the next billing period", async () => {
    mockClient.subscriptions.cancel.mockResolvedValueOnce({
      id: "sub_1",
      status: "active",
      items: [{ quantity: 1, price: { id: "pri_organization" } }],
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

describe("PaddleProvider.cancelSubscriptionImmediately", () => {
  it("ends the subscription now rather than at the next billing period", async () => {
    mockClient.subscriptions.cancel.mockResolvedValueOnce({
      id: "sub_1",
      customerId: "ctm_buyer",
      status: "canceled",
      items: [{ quantity: 1, price: { id: "pri_organization" } }],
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
        { id: "txn_free", status: "completed", details: { totals: { grandTotal: "0" } } },
        { id: "txn_paid", status: "paid", details: { totals: { grandTotal: "2900" } } },
      ]),
    );

    const summaries = await makeProvider().listPaidTransactions("sub_1");

    expect(mockClient.transactions.list).toHaveBeenCalledWith({
      subscriptionId: ["sub_1"],
      status: ["paid", "completed"],
    });
    expect(summaries).toEqual([
      { id: "txn_free", status: "completed", charged: false },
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
      new PaddleProvider(undefined, "sandbox").createCustomer("x@y.test", "Huglead"),
    ).rejects.toMatchObject({ name: "PaddleProviderError", kind: "unconfigured" });
    expect(mockClient.customers.create).not.toHaveBeenCalled();
  });

  it("maps a rate-limited ApiError (retryAfter) to rate_limited", async () => {
    mockClient.customers.create.mockRejectedValueOnce(
      makeApiError({ code: "too_many_requests", retryAfter: 30 }),
    );

    await expect(makeProvider().createCustomer("x@y.test", "Huglead")).rejects.toMatchObject({
      kind: "rate_limited",
    });
  });

  it("maps a service-type ApiError to unavailable", async () => {
    mockClient.customers.create.mockRejectedValueOnce(
      makeApiError({ type: "service", code: "internal_error" }),
    );

    await expect(makeProvider().createCustomer("x@y.test", "Huglead")).rejects.toMatchObject({
      kind: "unavailable",
    });
  });

  it("maps a request-type ApiError to failed", async () => {
    mockClient.customers.create.mockRejectedValueOnce(
      makeApiError({ type: "request", code: "bad_request" }),
    );

    await expect(makeProvider().createCustomer("x@y.test", "Huglead")).rejects.toMatchObject({
      kind: "failed",
    });
  });

  it("maps a TimeoutError to timeout", async () => {
    const timeout = new Error("timed out");
    timeout.name = "TimeoutError";
    mockClient.customers.create.mockRejectedValueOnce(timeout);

    await expect(makeProvider().createCustomer("x@y.test", "Huglead")).rejects.toMatchObject({
      kind: "timeout",
      message: "timed out",
    });
  });

  it("maps a generic network Error to unavailable carrying the message", async () => {
    mockClient.customers.create.mockRejectedValueOnce(new Error("connection reset"));

    await expect(makeProvider().createCustomer("x@y.test", "Huglead")).rejects.toMatchObject({
      kind: "unavailable",
      message: "connection reset",
    });
  });

  it("maps a non-Error rejection to a generic unavailable error", async () => {
    mockClient.customers.create.mockRejectedValueOnce("string failure");

    await expect(makeProvider().createCustomer("x@y.test", "Huglead")).rejects.toMatchObject({
      kind: "unavailable",
      message: "request failed",
    });
  });

  it("passes an existing PaddleProviderError through unchanged", async () => {
    const original = new PaddleProviderError("rate_limited", "too many");
    mockClient.customers.create.mockRejectedValueOnce(original);

    await expect(makeProvider().createCustomer("x@y.test", "Huglead")).rejects.toBe(original);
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
