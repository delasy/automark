import type { BillingAddress, Organization, OrganizationSubscription, User } from "@huglead/db";
import { errors, httpStatus } from "@huglead/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import type { PaddleSubscriptionSummary } from "../../../src/lib/payments/paddle-provider.js";
import type { OrganizationPlanBillingDeps } from "../../../src/services/organization-plan-billing.service.js";

const { mockRepositories, mockGetCheckoutPriceId, mockReportError } = vi.hoisted(() => ({
  mockReportError: vi.fn(),
  mockGetCheckoutPriceId: vi.fn<() => Promise<string | undefined>>(),
  mockRepositories: {
    organization: { findById: vi.fn<(id: string) => Promise<Organization | null>>() },
    user: { findById: vi.fn<(id: string) => Promise<User | null>>() },
    billingAddress: {
      findByOrganization: vi.fn<(organizationId: string) => Promise<BillingAddress | null>>(),
    },
    organizationSubscription: {
      findByOrganizationId:
        vi.fn<(organizationId: string) => Promise<OrganizationSubscription | null>>(),
      listDuePendingChanges: vi.fn<(dueBefore: Date) => Promise<OrganizationSubscription[]>>(),
      update: vi.fn<(id: string, data: unknown) => Promise<OrganizationSubscription>>(),
      updateIfNoNewerEvent:
        vi.fn<(id: string, occurredAt: Date, data: unknown) => Promise<boolean>>(),
      updateIfUnchanged: vi.fn<(id: string, updatedAt: Date, data: unknown) => Promise<boolean>>(),
    },
  },
}));

vi.mock("../../../src/lib/error-reporting.js", () => ({ reportError: mockReportError }));
vi.mock("@huglead/db", () => ({ repositories: mockRepositories }));
vi.mock("../../../src/lib/payments/paddle-price-catalog.js", () => ({
  planPriceCatalog: { getCheckoutPriceId: mockGetCheckoutPriceId },
}));
vi.mock("../../../src/lib/payments/paddle-provider.js", () => ({
  PaddleProviderError: class PaddleProviderError extends Error {
    public constructor(
      public readonly kind: string,
      message: string,
    ) {
      super(message);
      this.name = "PaddleProviderError";
    }
  },
}));

const { OrganizationPlanBillingService } =
  await import("../../../src/services/organization-plan-billing.service.js");
const { PaddleProviderError } = await import("../../../src/lib/payments/paddle-provider.js");

const ORGANIZATION_ID = "t_1";
const CUSTOMER_ID = "ctm_buyer";

const buyer = { id: "u_1", email: "owner@example.com", name: "Owner" };

const baseUser: User = {
  id: "u_1",
  name: "Owner",
  email: "owner@example.com",
  emailVerified: true,
  image: null,
  lastOrganizationId: ORGANIZATION_ID,
  paddleCustomerId: CUSTOMER_ID,
  trialUsedAt: null,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
};

const baseOrganization: Organization = {
  id: ORGANIZATION_ID,
  name: "Alpha",
  slug: "alpha",
  onboardingPlan: null,
  onboardingBillingInterval: null,
  logoKey: null,
  previewUsedAt: null,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  deletedAt: null,
};

const baseAddress: BillingAddress = {
  id: "ba_1",
  organizationId: ORGANIZATION_ID,
  name: "Huglead Inc",
  country: "US",
  line1: "1 Market St",
  line2: null,
  city: "San Francisco",
  state: "CA",
  postalCode: "94105",
  createdAt: new Date("2026-05-26T00:00:00.000Z"),
  updatedAt: new Date("2026-05-26T00:00:00.000Z"),
};

const baseSubscription: OrganizationSubscription = {
  id: "ts_1",
  organizationId: ORGANIZATION_ID,
  plan: "organization",
  paddleSubscriptionId: "sub_1",
  status: "active",
  currentPeriodStart: new Date("2026-07-01T00:00:00.000Z"),
  currentPeriodEnd: new Date("2026-08-01T00:00:00.000Z"),
  billingInterval: "month",
  pendingPlan: null,
  pendingBillingInterval: null,
  pendingCancel: false,
  pendingEffectiveAt: null,
  lastPaddleEventAt: null,
  createdAt: new Date("2026-07-01T00:00:00.000Z"),
  updatedAt: new Date("2026-07-01T00:00:00.000Z"),
};

function makeSummary(
  scheduledChange: PaddleSubscriptionSummary["scheduledChange"] = null,
): PaddleSubscriptionSummary {
  return {
    customerId: CUSTOMER_ID,
    status: "active",
    priceId: "pri_organization",
    currentPeriodStart: new Date("2026-07-01T00:00:00.000Z"),
    currentPeriodEnd: new Date("2026-08-01T00:00:00.000Z"),
    scheduledChange,
  };
}

interface BillingTestDeps {
  paddle: ReturnType<typeof mockDeep<OrganizationPlanBillingDeps["paddle"]>>;
  paddleAccount: ReturnType<typeof mockDeep<OrganizationPlanBillingDeps["paddleAccount"]>>;
  cancelOrganizationSubscription: Mock<
    OrganizationPlanBillingDeps["cancelOrganizationSubscription"]
  >;
}

function makeDeps(): BillingTestDeps {
  const paddle = mockDeep<OrganizationPlanBillingDeps["paddle"]>();
  paddle.isConfigured.mockReturnValue(true);
  paddle.createSubscriptionTransaction.mockResolvedValue("txn_1");
  paddle.closeUnpaidOrganizationCheckouts.mockResolvedValue("closed");
  paddle.hasOpenOrganizationSubscription.mockResolvedValue(false);
  paddle.removeScheduledChange.mockResolvedValue(makeSummary());
  paddle.getSubscription.mockResolvedValue(makeSummary());
  paddle.createCustomerPortalSession.mockResolvedValue({
    overview: "https://portal.example/overview",
    subscriptions: [
      { id: "sub_1", updateSubscriptionPaymentMethod: "https://portal.example/sub_1/card" },
    ],
  });
  paddle.cancelSubscription.mockResolvedValue(
    makeSummary({ effectiveAt: new Date("2026-08-01T00:00:00.000Z") }),
  );

  const paddleAccount = mockDeep<OrganizationPlanBillingDeps["paddleAccount"]>();
  paddleAccount.ensureCustomerAndAddress.mockResolvedValue({
    customerId: "ctm_1",
    addressId: "add_1",
  });

  return {
    paddle,
    paddleAccount,
    cancelOrganizationSubscription: vi
      .fn<OrganizationPlanBillingDeps["cancelOrganizationSubscription"]>()
      .mockResolvedValue(undefined),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetCheckoutPriceId.mockResolvedValue("pri_organization");
  mockRepositories.organization.findById.mockResolvedValue(baseOrganization);
  mockRepositories.user.findById.mockResolvedValue(baseUser);
  mockRepositories.billingAddress.findByOrganization.mockResolvedValue(baseAddress);
  mockRepositories.organizationSubscription.findByOrganizationId.mockResolvedValue(null);
  mockRepositories.organizationSubscription.listDuePendingChanges.mockResolvedValue([]);
  mockRepositories.organizationSubscription.update.mockResolvedValue(baseSubscription);
  mockRepositories.organizationSubscription.updateIfNoNewerEvent.mockResolvedValue(true);
  mockRepositories.organizationSubscription.updateIfUnchanged.mockResolvedValue(true);
});

describe("OrganizationPlanBillingService.createCheckout", () => {
  it("throws 502 when the Paddle client is not configured", async () => {
    const deps = makeDeps();
    deps.paddle.isConfigured.mockReturnValue(false);

    await expect(
      new OrganizationPlanBillingService(deps).createCheckout(ORGANIZATION_ID, buyer),
    ).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
    });
    expect(deps.paddle.createSubscriptionTransaction).not.toHaveBeenCalled();
  });

  it("throws 502 and opens no checkout and reports it when Paddle holds no price that matches the plan", async () => {
    const deps = makeDeps();
    mockGetCheckoutPriceId.mockResolvedValue(undefined);

    await expect(
      new OrganizationPlanBillingService(deps).createCheckout(ORGANIZATION_ID, buyer),
    ).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
    });
    expect(deps.paddle.createSubscriptionTransaction).not.toHaveBeenCalled();
  });

  it("throws 502 and reports the phase when the price catalog cannot be read", async () => {
    const deps = makeDeps();
    mockGetCheckoutPriceId.mockRejectedValue(new PaddleProviderError("unavailable", "paddle down"));

    await expect(
      new OrganizationPlanBillingService(deps).createCheckout(ORGANIZATION_ID, buyer),
    ).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
    });
    expect(mockReportError).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        extra: { phase: "organization_plan_price_lookup_paddle", kind: "unavailable" },
      }),
    );
    expect(deps.paddle.createSubscriptionTransaction).not.toHaveBeenCalled();
  });

  it("throws 404 when the organization does not exist", async () => {
    const deps = makeDeps();
    mockRepositories.organization.findById.mockResolvedValue(null);

    await expect(
      new OrganizationPlanBillingService(deps).createCheckout(ORGANIZATION_ID, buyer),
    ).rejects.toMatchObject({ status: httpStatus.NOT_FOUND, message: errors.NOT_FOUND });
  });

  it("maps a Paddle provider failure to 502 and reports it", async () => {
    const deps = makeDeps();
    deps.paddle.createSubscriptionTransaction.mockRejectedValue(
      new PaddleProviderError("unavailable", "paddle down"),
    );

    await expect(
      new OrganizationPlanBillingService(deps).createCheckout(ORGANIZATION_ID, buyer),
    ).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
    });
    expect(mockReportError).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        extra: { phase: "organization_plan_checkout_paddle", kind: "unavailable" },
      }),
    );
  });

  it("maps an unexpected failure to 500 and reports it", async () => {
    const deps = makeDeps();
    deps.paddle.createSubscriptionTransaction.mockRejectedValue(new Error("boom"));

    await expect(
      new OrganizationPlanBillingService(deps).createCheckout(ORGANIZATION_ID, buyer),
    ).rejects.toMatchObject({
      status: httpStatus.INTERNAL_SERVER_ERROR,
      message: errors.INTERNAL_SERVER_ERROR,
    });
    expect(mockReportError).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ extra: { phase: "organization_plan_checkout_unexpected" } }),
    );
  });
});

const clearedSlot = { pendingCancel: false, pendingEffectiveAt: null };

function live(overrides: Partial<OrganizationSubscription> = {}): void {
  mockRepositories.organizationSubscription.findByOrganizationId.mockResolvedValue({
    ...baseSubscription,
    ...overrides,
  });
}

const PENDING_AT = new Date("2026-08-01T00:00:00.000Z");

describe("OrganizationPlanBillingService.cancel", () => {
  it("still writes the scheduled cancel when a newer webhook landed while Paddle was called", async () => {
    const deps = makeDeps();
    live();
    mockRepositories.organizationSubscription.updateIfNoNewerEvent.mockResolvedValueOnce(false);

    await new OrganizationPlanBillingService(deps).cancel(ORGANIZATION_ID);

    expect(mockRepositories.organizationSubscription.update).toHaveBeenCalledExactlyOnceWith(
      "ts_1",
      {
        pendingCancel: true,
        pendingEffectiveAt: PENDING_AT,
      },
    );
  });

  it("falls back to the current period end when Paddle reports no scheduled change", async () => {
    const deps = makeDeps();
    live();
    deps.paddle.cancelSubscription.mockResolvedValue(makeSummary());

    await new OrganizationPlanBillingService(deps).cancel(ORGANIZATION_ID);

    expect(mockRepositories.organizationSubscription.updateIfNoNewerEvent).toHaveBeenCalledWith(
      "ts_1",
      expect.any(Date),
      expect.objectContaining({ pendingEffectiveAt: baseSubscription.currentPeriodEnd }),
    );
  });

  it("keeps the stored period when Paddle's answer carries none", async () => {
    const deps = makeDeps();
    live();
    deps.paddle.cancelSubscription.mockResolvedValue({
      ...makeSummary({ effectiveAt: PENDING_AT }),
      currentPeriodEnd: null,
      currentPeriodStart: null,
    });

    await new OrganizationPlanBillingService(deps).cancel(ORGANIZATION_ID);

    expect(
      mockRepositories.organizationSubscription.updateIfNoNewerEvent,
    ).toHaveBeenCalledExactlyOnceWith("ts_1", expect.any(Date), {
      lastPaddleEventAt: expect.any(Date),
      pendingCancel: true,
      pendingEffectiveAt: PENDING_AT,
    });
  });

  it("maps a Paddle failure to 502 and reports it under the cancel phase", async () => {
    const deps = makeDeps();
    live();
    deps.paddle.cancelSubscription.mockRejectedValue(
      new PaddleProviderError("unavailable", "paddle down"),
    );

    await expect(
      new OrganizationPlanBillingService(deps).cancel(ORGANIZATION_ID),
    ).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
    });
    expect(mockReportError).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        extra: { phase: "organization_plan_cancel_paddle", kind: "unavailable" },
      }),
    );
    expect(mockRepositories.organizationSubscription.update).not.toHaveBeenCalled();
    expect(mockRepositories.organizationSubscription.updateIfNoNewerEvent).not.toHaveBeenCalled();
  });
});

describe("OrganizationPlanBillingService.undoCancel", () => {
  it("still clears the slot when a newer webhook landed while the cancel was taken back", async () => {
    const deps = makeDeps();
    live({ pendingCancel: true, pendingEffectiveAt: PENDING_AT });
    mockRepositories.organizationSubscription.updateIfNoNewerEvent.mockResolvedValueOnce(false);

    await new OrganizationPlanBillingService(deps).undoCancel(ORGANIZATION_ID);

    expect(mockRepositories.organizationSubscription.update).toHaveBeenCalledExactlyOnceWith(
      "ts_1",
      clearedSlot,
    );
  });
});

describe("OrganizationPlanBillingService.getPaymentMethodLink", () => {
  it("mints the link while a payment is overdue, so the card can be replaced", async () => {
    const deps = makeDeps();
    live({ status: "past_due" });

    await expect(
      new OrganizationPlanBillingService(deps).getPaymentMethodLink(ORGANIZATION_ID, "u_1"),
    ).resolves.toEqual({ url: "https://portal.example/sub_1/card" });
  });

  it.each([
    ["who has never been a Paddle customer", { ...baseUser, paddleCustomerId: null }],
    ["whose user row is gone", null],
  ])("throws 404 for a caller %s", async (_case, caller) => {
    const deps = makeDeps();
    live();
    mockRepositories.user.findById.mockResolvedValue(caller);

    await expect(
      new OrganizationPlanBillingService(deps).getPaymentMethodLink(ORGANIZATION_ID, "u_1"),
    ).rejects.toMatchObject({ status: httpStatus.NOT_FOUND, message: errors.NOT_FOUND });
    expect(deps.paddle.getSubscription).not.toHaveBeenCalled();
  });

  it("throws 404 once the subscription has been canceled, since nothing is charged", async () => {
    const deps = makeDeps();
    live({ status: "canceled" });

    await expect(
      new OrganizationPlanBillingService(deps).getPaymentMethodLink(ORGANIZATION_ID, "u_1"),
    ).rejects.toMatchObject({ status: httpStatus.NOT_FOUND, message: errors.NOT_FOUND });
    expect(deps.paddle.createCustomerPortalSession).not.toHaveBeenCalled();
  });

  it("throws 404 when Paddle no longer holds the subscription the row points at", async () => {
    const deps = makeDeps();
    live();
    deps.paddle.getSubscription.mockResolvedValue(null);

    await expect(
      new OrganizationPlanBillingService(deps).getPaymentMethodLink(ORGANIZATION_ID, "u_1"),
    ).rejects.toMatchObject({ status: httpStatus.NOT_FOUND, message: errors.NOT_FOUND });
    expect(deps.paddle.createCustomerPortalSession).not.toHaveBeenCalled();
  });

  it("throws 502 when Paddle is not configured, before reading anything", async () => {
    const deps = makeDeps();
    live();
    deps.paddle.isConfigured.mockReturnValue(false);

    await expect(
      new OrganizationPlanBillingService(deps).getPaymentMethodLink(ORGANIZATION_ID, "u_1"),
    ).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
    });
    expect(deps.paddle.getSubscription).not.toHaveBeenCalled();
    expect(mockRepositories.organizationSubscription.findByOrganizationId).not.toHaveBeenCalled();
    expect(mockRepositories.user.findById).not.toHaveBeenCalled();
  });

  it("maps a Paddle failure to 502 and reports it under the payment-method phase", async () => {
    const deps = makeDeps();
    live();
    deps.paddle.createCustomerPortalSession.mockRejectedValue(
      new PaddleProviderError("unavailable", "portal down"),
    );

    await expect(
      new OrganizationPlanBillingService(deps).getPaymentMethodLink(ORGANIZATION_ID, "u_1"),
    ).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
    });
    expect(mockReportError).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        extra: { phase: "organization_plan_payment_method_paddle", kind: "unavailable" },
      }),
    );
  });

  it("refuses to fall back to the account-wide overview when the deep link is missing", async () => {
    const deps = makeDeps();
    live();
    deps.paddle.createCustomerPortalSession.mockResolvedValue({
      overview: "https://portal.example/overview",
      subscriptions: [],
    });

    await expect(
      new OrganizationPlanBillingService(deps).getPaymentMethodLink(ORGANIZATION_ID, "u_1"),
    ).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
    });
    expect(mockReportError).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        extra: { phase: "organization_plan_payment_method_paddle", kind: "failed" },
      }),
    );
  });
});

const NOW = new Date("2026-07-31T23:15:00.000Z");
const CANCEL_DUE_AT = new Date("2026-07-31T23:00:00.000Z");

function due(...overrides: Array<Partial<OrganizationSubscription>>): void {
  const rows = overrides.map((override, index) => ({
    ...baseSubscription,
    id: `ts_${index + 1}`,
    organizationId: `t_${index + 1}`,
    paddleSubscriptionId: `sub_${index + 1}`,
    pendingCancel: true,
    pendingEffectiveAt: CANCEL_DUE_AT,
    ...override,
  }));

  mockRepositories.organizationSubscription.listDuePendingChanges.mockResolvedValue(rows);
}

function canceledSummary(): PaddleSubscriptionSummary {
  return {
    ...makeSummary(),
    status: "canceled",
    priceId: "pri_organization",
    currentPeriodStart: new Date("2026-07-01T00:00:00.000Z"),
    currentPeriodEnd: CANCEL_DUE_AT,
  };
}

describe("OrganizationPlanBillingService.applyDuePendingChanges", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("asks only for the cancellations that are due now", async () => {
    const deps = makeDeps();

    await new OrganizationPlanBillingService(deps).applyDuePendingChanges();

    expect(
      mockRepositories.organizationSubscription.listDuePendingChanges,
    ).toHaveBeenCalledExactlyOnceWith(NOW);
    expect(deps.paddle.getSubscription).not.toHaveBeenCalled();
  });

  it("restricts the organization as the lost cancel webhook would once Paddle shows it canceled", async () => {
    const deps = makeDeps();
    deps.paddle.getSubscription.mockResolvedValue(canceledSummary());
    due({});

    await new OrganizationPlanBillingService(deps).applyDuePendingChanges();

    expect(deps.paddle.getSubscription).toHaveBeenCalledExactlyOnceWith("sub_1");
    expect(deps.cancelOrganizationSubscription).toHaveBeenCalledExactlyOnceWith({
      paddleEventId: "reconcile:ts_1",
      occurredAt: NOW,
      paddleSubscriptionId: "sub_1",
      customerId: CUSTOMER_ID,
      organizationId: "t_1",
      priceId: "pri_organization",
      status: "canceled",
      currentPeriodStart: new Date("2026-07-01T00:00:00.000Z"),
      currentPeriodEnd: CANCEL_DUE_AT,
      cancelEffectiveAt: null,
    });
    expect(mockRepositories.organizationSubscription.updateIfUnchanged).not.toHaveBeenCalled();
  });

  it("clears a due cancellation that was taken back in Paddle", async () => {
    const deps = makeDeps();
    deps.paddle.getSubscription.mockResolvedValue(makeSummary(null));
    due({});

    await new OrganizationPlanBillingService(deps).applyDuePendingChanges();

    expect(
      mockRepositories.organizationSubscription.updateIfUnchanged,
    ).toHaveBeenCalledExactlyOnceWith("ts_1", baseSubscription.updatedAt, clearedSlot);
    expect(deps.cancelOrganizationSubscription).not.toHaveBeenCalled();
  });

  it("leaves a due cancellation Paddle still has scheduled for a later run", async () => {
    const deps = makeDeps();
    deps.paddle.getSubscription.mockResolvedValue(makeSummary({ effectiveAt: CANCEL_DUE_AT }));
    due({});

    await new OrganizationPlanBillingService(deps).applyDuePendingChanges();

    expect(deps.cancelOrganizationSubscription).not.toHaveBeenCalled();
    expect(mockRepositories.organizationSubscription.updateIfUnchanged).not.toHaveBeenCalled();
  });

  it("reports a due cancellation Paddle holds no subscription for, and leaves the row", async () => {
    const deps = makeDeps();
    deps.paddle.getSubscription.mockResolvedValue(null);
    due({});

    await new OrganizationPlanBillingService(deps).applyDuePendingChanges();

    expect(mockReportError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "Paddle holds no subscription for a cancellation that is due",
      }),
      {
        extra: {
          phase: "organization_plan_pending_apply",
          organizationId: "t_1",
          paddleSubscriptionId: "sub_1",
        },
      },
    );
    expect(deps.cancelOrganizationSubscription).not.toHaveBeenCalled();
    expect(mockRepositories.organizationSubscription.updateIfUnchanged).not.toHaveBeenCalled();
  });

  it("reports a failed row and keeps settling the rest", async () => {
    const deps = makeDeps();
    deps.paddle.getSubscription
      .mockRejectedValueOnce(new PaddleProviderError("unavailable", "paddle down"))
      .mockResolvedValueOnce(canceledSummary());
    due({}, {});

    await new OrganizationPlanBillingService(deps).applyDuePendingChanges();

    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(expect.any(Error), {
      extra: {
        phase: "organization_plan_pending_apply",
        organizationId: "t_1",
        paddleSubscriptionId: "sub_1",
      },
    });
    expect(deps.cancelOrganizationSubscription).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ organizationId: "t_2" }),
    );
  });
});
