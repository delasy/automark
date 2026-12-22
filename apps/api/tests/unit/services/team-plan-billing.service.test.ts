import type {
  BillingAddress,
  Prisma,
  PrismaClient,
  Team,
  TeamMemberWithUser,
  TeamSubscription,
  User,
} from "@automark/db";
import { errors, httpStatus } from "@automark/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import type { PlanPriceKey } from "../../../src/lib/payments/paddle-price-catalog.js";
import type { PaddleSubscriptionSummary } from "../../../src/lib/payments/paddle-provider.js";
import type { TeamPlanBillingDeps } from "../../../src/services/team-plan-billing.service.js";

const {
  mockPrisma,
  mockTx,
  mockRepositories,
  mockGetPriceId,
  mockReportError,
  PrismaClientKnownRequestError,
} = await vi.hoisted(async () => {
  const { mockDeep: hoistedMockDeep } = await import("vitest-mock-extended");

  class PrismaClientKnownRequestError extends Error {
    public code: string;

    public constructor(message: string, params: { code: string }) {
      super(message);
      this.code = params.code;
    }
  }

  return {
    mockPrisma: hoistedMockDeep<PrismaClient>(),
    mockTx: hoistedMockDeep<Prisma.TransactionClient>(),
    PrismaClientKnownRequestError,
    mockReportError: vi.fn(),
    mockGetPriceId: vi.fn<(key: PlanPriceKey) => Promise<string | undefined>>(),
    mockRepositories: {
      team: { findById: vi.fn<(id: string) => Promise<Team | null>>() },
      user: { findById: vi.fn<(id: string) => Promise<User | null>>() },
      billingAddress: { findByTeam: vi.fn<(teamId: string) => Promise<BillingAddress | null>>() },
      teamMember: {
        countForTeam: vi.fn<(teamId: string, tx?: unknown) => Promise<number>>(),
        findTrialEligibleTeamIds:
          vi.fn<(teamIds: string[], tx?: unknown) => Promise<Set<string>>>(),
        findOwnerWithUser: vi.fn<(teamId: string) => Promise<TeamMemberWithUser | null>>(),
      },
      teamInvite: {
        countUnexpiredPendingForTeam: vi.fn<(teamId: string, tx?: unknown) => Promise<number>>(),
      },
      teamSubscription: {
        findByTeamId: vi.fn<(teamId: string, tx?: unknown) => Promise<TeamSubscription | null>>(),
        listDuePendingChanges: vi.fn<(dueBefore: Date) => Promise<TeamSubscription[]>>(),
        update: vi.fn<(id: string, data: unknown, tx?: unknown) => Promise<TeamSubscription>>(),
        updateIfNoNewerEvent:
          vi.fn<(id: string, occurredAt: Date, data: unknown) => Promise<boolean>>(),
        updateIfUnchanged:
          vi.fn<(id: string, updatedAt: Date, data: unknown) => Promise<boolean>>(),
        updateWhilePendingEmpty:
          vi.fn<(id: string, data: unknown, tx?: unknown) => Promise<boolean>>(),
        updateWhilePendingFilled: vi.fn<(id: string, data: unknown) => Promise<boolean>>(),
      },
    },
  };
});

vi.mock("../../../src/lib/error-reporting.js", () => ({ reportError: mockReportError }));
const { mockRunSequential } = vi.hoisted(() => ({
  mockRunSequential: vi.fn<(run: (tx: unknown) => Promise<unknown>) => Promise<unknown>>(),
}));

vi.mock("@automark/db", () => ({
  runNonAtomicSequence: mockRunSequential,
  prisma: mockPrisma,
  Prisma: {
    PrismaClientKnownRequestError,
  },
  repositories: mockRepositories,
}));
vi.mock("../../../src/lib/payments/paddle-price-catalog.js", () => ({
  planPriceCatalog: { getPriceId: mockGetPriceId },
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

const { TeamPlanBillingService } =
  await import("../../../src/services/team-plan-billing.service.js");
const { PaddleProviderError } = await import("../../../src/lib/payments/paddle-provider.js");

const TEAM_ID = "t_1";
const CUSTOMER_ID = "ctm_buyer";

const buyer = { id: "u_1", email: "owner@example.com", name: "Owner" };

const baseUser: User = {
  id: "u_1",
  name: "Owner",
  email: "owner@example.com",
  emailVerified: true,
  image: null,
  lastTeamId: TEAM_ID,
  paddleCustomerId: CUSTOMER_ID,
  trialUsedAt: null,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
};

const baseTeam: Team = {
  id: TEAM_ID,
  name: "Alpha",
  slug: "alpha",
  onboardingPlan: null,
  onboardingBillingInterval: null,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  deletedAt: null,
};

const baseAddress: BillingAddress = {
  id: "ba_1",
  teamId: TEAM_ID,
  name: "Automark Inc",
  country: "US",
  line1: "1 Market St",
  line2: null,
  city: "San Francisco",
  state: "CA",
  postalCode: "94105",
  createdAt: new Date("2026-05-26T00:00:00.000Z"),
  updatedAt: new Date("2026-05-26T00:00:00.000Z"),
};

const baseSubscription: TeamSubscription = {
  id: "ts_1",
  teamId: TEAM_ID,
  plan: "team",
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
    priceId: "pri_team",
    currentPeriodStart: new Date("2026-07-01T00:00:00.000Z"),
    currentPeriodEnd: new Date("2026-08-01T00:00:00.000Z"),
    scheduledChange,
  };
}

const owner: TeamMemberWithUser = {
  id: "tm_1",
  teamId: TEAM_ID,
  userId: "u_1",
  role: "owner",
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  user: { id: "u_1", name: "Owner", email: "owner@example.com", image: null },
};

interface BillingTestDeps {
  paddle: ReturnType<typeof mockDeep<TeamPlanBillingDeps["paddle"]>>;
  paddleAccount: ReturnType<typeof mockDeep<TeamPlanBillingDeps["paddleAccount"]>>;
  cancelTeamSubscription: Mock<TeamPlanBillingDeps["cancelTeamSubscription"]>;
  sendDowngradeDroppedEmail: Mock<TeamPlanBillingDeps["sendDowngradeDroppedEmail"]>;
}

function makeDeps(): BillingTestDeps {
  const paddle = mockDeep<TeamPlanBillingDeps["paddle"]>();
  paddle.isConfigured.mockReturnValue(true);
  paddle.createSubscriptionTransaction.mockResolvedValue("txn_1");
  paddle.updateSubscription.mockResolvedValue(makeSummary());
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

  const paddleAccount = mockDeep<TeamPlanBillingDeps["paddleAccount"]>();
  paddleAccount.ensureCustomerAndAddress.mockResolvedValue({
    customerId: "ctm_1",
    addressId: "add_1",
  });

  return {
    paddle,
    paddleAccount,
    cancelTeamSubscription: vi
      .fn<TeamPlanBillingDeps["cancelTeamSubscription"]>()
      .mockResolvedValue(undefined),
    sendDowngradeDroppedEmail: vi
      .fn<TeamPlanBillingDeps["sendDowngradeDroppedEmail"]>()
      .mockResolvedValue(undefined),
  };
}

function priceIdFor({ plan, interval, variant }: PlanPriceKey): string {
  const base = interval === "year" ? `pri_${plan}_year` : `pri_${plan}`;
  return variant === "trial" ? `${base}_trial` : base;
}

function mockMembers(members: number): void {
  mockRepositories.teamMember.countForTeam.mockResolvedValue(members);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetPriceId.mockImplementation((key) => Promise.resolve(priceIdFor(key)));
  mockRepositories.teamMember.findTrialEligibleTeamIds.mockResolvedValue(new Set([TEAM_ID]));
  mockRepositories.team.findById.mockResolvedValue(baseTeam);
  mockRepositories.user.findById.mockResolvedValue(baseUser);
  mockRepositories.billingAddress.findByTeam.mockResolvedValue(baseAddress);
  mockRepositories.teamSubscription.findByTeamId.mockResolvedValue(null);
  mockRepositories.teamSubscription.listDuePendingChanges.mockResolvedValue([]);
  mockRepositories.teamSubscription.update.mockResolvedValue(baseSubscription);
  mockRepositories.teamSubscription.updateIfNoNewerEvent.mockResolvedValue(true);
  mockRepositories.teamSubscription.updateIfUnchanged.mockResolvedValue(true);
  mockRepositories.teamSubscription.updateWhilePendingEmpty.mockResolvedValue(true);
  mockRepositories.teamSubscription.updateWhilePendingFilled.mockResolvedValue(true);
  mockRepositories.teamMember.findOwnerWithUser.mockResolvedValue(owner);
  mockRepositories.teamInvite.countUnexpiredPendingForTeam.mockResolvedValue(0);
  mockMembers(1);
  mockRunSequential.mockImplementation(async (callback) => {
    if (typeof callback === "function") {
      return callback(mockTx);
    }

    return callback;
  });
});

describe("TeamPlanBillingService.createCheckout", () => {
  it("throws 502 when the Paddle client is not configured", async () => {
    const deps = makeDeps();
    deps.paddle.isConfigured.mockReturnValue(false);

    await expect(
      new TeamPlanBillingService(deps).createCheckout(
        TEAM_ID,
        { plan: "team", interval: "month" },
        buyer,
      ),
    ).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
    });
    expect(deps.paddle.createSubscriptionTransaction).not.toHaveBeenCalled();
  });

  it("throws 502 when Paddle holds no trial price for the plan", async () => {
    const deps = makeDeps();
    mockGetPriceId.mockResolvedValue(undefined);

    await expect(
      new TeamPlanBillingService(deps).createCheckout(
        TEAM_ID,
        { plan: "business", interval: "month" },
        buyer,
      ),
    ).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
    });
    expect(deps.paddle.createSubscriptionTransaction).not.toHaveBeenCalled();
  });

  it("throws 502 and reports the phase when the price catalog cannot be read", async () => {
    const deps = makeDeps();
    mockGetPriceId.mockRejectedValue(new PaddleProviderError("unavailable", "paddle down"));

    await expect(
      new TeamPlanBillingService(deps).createCheckout(
        TEAM_ID,
        { plan: "team", interval: "month" },
        buyer,
      ),
    ).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
    });
    expect(mockReportError).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        extra: { phase: "team_plan_price_lookup_paddle", kind: "unavailable" },
      }),
    );
    expect(deps.paddle.createSubscriptionTransaction).not.toHaveBeenCalled();
  });

  it("throws 404 when the team does not exist", async () => {
    const deps = makeDeps();
    mockRepositories.team.findById.mockResolvedValue(null);

    await expect(
      new TeamPlanBillingService(deps).createCheckout(
        TEAM_ID,
        { plan: "team", interval: "month" },
        buyer,
      ),
    ).rejects.toMatchObject({ status: httpStatus.NOT_FOUND, message: errors.NOT_FOUND });
  });

  it("maps a Paddle provider failure to 502 and reports it", async () => {
    const deps = makeDeps();
    deps.paddle.createSubscriptionTransaction.mockRejectedValue(
      new PaddleProviderError("unavailable", "paddle down"),
    );

    await expect(
      new TeamPlanBillingService(deps).createCheckout(
        TEAM_ID,
        { plan: "team", interval: "month" },
        buyer,
      ),
    ).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
    });
    expect(mockReportError).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        extra: { phase: "team_plan_checkout_paddle", kind: "unavailable" },
      }),
    );
  });

  it("maps an unexpected failure to 500 and reports it", async () => {
    const deps = makeDeps();
    deps.paddle.createSubscriptionTransaction.mockRejectedValue(new Error("boom"));

    await expect(
      new TeamPlanBillingService(deps).createCheckout(
        TEAM_ID,
        { plan: "team", interval: "month" },
        buyer,
      ),
    ).rejects.toMatchObject({
      status: httpStatus.INTERNAL_SERVER_ERROR,
      message: errors.INTERNAL_SERVER_ERROR,
    });
    expect(mockReportError).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ extra: { phase: "team_plan_checkout_unexpected" } }),
    );
  });
});

const clearedSlot = {
  pendingPlan: null,
  pendingBillingInterval: null,
  pendingCancel: false,
  pendingEffectiveAt: null,
};

function live(overrides: Partial<TeamSubscription> = {}): void {
  mockRepositories.teamSubscription.findByTeamId.mockResolvedValue({
    ...baseSubscription,
    ...overrides,
  });
}

function lastUpdateData(): unknown {
  return mockRepositories.teamSubscription.update.mock.lastCall?.[1];
}

function lastRecordedData(): unknown {
  return mockRepositories.teamSubscription.updateIfNoNewerEvent.mock.lastCall?.[2];
}

const PENDING_AT = new Date("2026-08-01T00:00:00.000Z");

describe("TeamPlanBillingService.changePlan during a trial", () => {
  it("moves an annual trial back to its annual trial price when it outgrew the downgrade", async () => {
    const deps = makeDeps();
    live({ plan: "business", status: "trialing", billingInterval: "year" });
    mockRepositories.teamMember.countForTeam.mockResolvedValueOnce(1).mockResolvedValueOnce(2);

    await expect(
      new TeamPlanBillingService(deps).changePlan(TEAM_ID, "solo"),
    ).rejects.toMatchObject({
      status: httpStatus.CONFLICT,
      message: errors.PLAN_MEMBER_CAP_EXCEEDED,
    });
    expect(deps.paddle.updateSubscription).toHaveBeenNthCalledWith(1, "sub_1", {
      priceId: "pri_solo_year_trial",
      prorationBillingMode: "do_not_bill",
    });
    expect(deps.paddle.updateSubscription).toHaveBeenNthCalledWith(2, "sub_1", {
      priceId: "pri_business_year_trial",
      prorationBillingMode: "do_not_bill",
    });
    expect(lastRecordedData()).toMatchObject({ plan: "business", billingInterval: "year" });
  });

  it("downgrades at once to the target's trial price when the team fits it", async () => {
    const deps = makeDeps();
    live({ plan: "business", status: "trialing" });

    await new TeamPlanBillingService(deps).changePlan(TEAM_ID, "solo");

    expect(deps.paddle.updateSubscription).toHaveBeenCalledExactlyOnceWith("sub_1", {
      priceId: "pri_solo_trial",
      prorationBillingMode: "do_not_bill",
    });
    expect(mockRepositories.teamSubscription.updateWhilePendingEmpty).not.toHaveBeenCalled();
  });

  it("puts the plan back when Paddle refuses the downgrade", async () => {
    const deps = makeDeps();
    live({ plan: "business", status: "trialing" });
    deps.paddle.updateSubscription.mockRejectedValueOnce(
      new PaddleProviderError("failed", "paddle down"),
    );

    await expect(new TeamPlanBillingService(deps).changePlan(TEAM_ID, "solo")).rejects.toThrow();
    expect(lastUpdateData()).toEqual({ plan: "business" });
  });
});

describe("TeamPlanBillingService.changePlan on an active subscription", () => {
  it("stamps an upgrade with the time it called Paddle, so a webhook that landed meanwhile wins", async () => {
    const calledAt = new Date("2026-07-10T12:00:00.000Z");
    vi.useFakeTimers({ now: calledAt });

    try {
      const deps = makeDeps();
      live();

      await new TeamPlanBillingService(deps).changePlan(TEAM_ID, "business");

      expect(mockRepositories.teamSubscription.updateIfNoNewerEvent).toHaveBeenCalledWith(
        "ts_1",
        calledAt,
        expect.objectContaining({ plan: "business", lastPaddleEventAt: calledAt }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("writes nothing more once a newer webhook already mirrors the upgrade", async () => {
    const deps = makeDeps();
    live();
    mockRepositories.teamSubscription.updateIfNoNewerEvent.mockResolvedValueOnce(false);

    await new TeamPlanBillingService(deps).changePlan(TEAM_ID, "business");

    expect(mockRepositories.teamSubscription.updateIfNoNewerEvent).toHaveBeenCalledTimes(1);
    expect(mockRepositories.teamSubscription.update).not.toHaveBeenCalled();
  });

  it("refuses a downgrade while members plus pending invites exceed the smaller plan's member cap", async () => {
    const deps = makeDeps();
    live({ plan: "business" });
    mockMembers(4);
    mockRepositories.teamInvite.countUnexpiredPendingForTeam.mockResolvedValue(2);

    await expect(
      new TeamPlanBillingService(deps).changePlan(TEAM_ID, "team"),
    ).rejects.toMatchObject({
      status: httpStatus.CONFLICT,
      message: errors.PLAN_MEMBER_CAP_EXCEEDED,
    });
    expect(mockRepositories.teamSubscription.updateWhilePendingEmpty).not.toHaveBeenCalled();
  });

  it("counts pending invites only when scheduling, not for a trial's immediate downgrade", async () => {
    const deps = makeDeps();
    live({ plan: "business", status: "trialing" });
    mockMembers(1);
    mockRepositories.teamInvite.countUnexpiredPendingForTeam.mockResolvedValue(3);

    await new TeamPlanBillingService(deps).changePlan(TEAM_ID, "solo");

    expect(mockRepositories.teamInvite.countUnexpiredPendingForTeam).not.toHaveBeenCalled();
    expect(deps.paddle.updateSubscription).toHaveBeenCalledWith(
      "sub_1",
      expect.objectContaining({ priceId: "pri_solo_trial" }),
    );
  });

  it("rejects when another writer schedules a pending change first", async () => {
    const deps = makeDeps();
    live({ plan: "business" });
    mockRepositories.teamSubscription.updateWhilePendingEmpty.mockResolvedValueOnce(false);

    await expect(
      new TeamPlanBillingService(deps).changePlan(TEAM_ID, "team"),
    ).rejects.toMatchObject({
      status: httpStatus.CONFLICT,
      message: errors.PENDING_CHANGE_SCHEDULED,
    });
  });

  it("rejects a downgrade once a re-read shows the plan is no longer above the target", async () => {
    const deps = makeDeps();
    mockRepositories.teamSubscription.findByTeamId
      .mockResolvedValueOnce({ ...baseSubscription, plan: "business" })
      .mockResolvedValueOnce({ ...baseSubscription, plan: "team" });

    await expect(
      new TeamPlanBillingService(deps).changePlan(TEAM_ID, "team"),
    ).rejects.toMatchObject({ status: httpStatus.CONFLICT, message: errors.CONFLICT });
    expect(mockRepositories.teamSubscription.updateWhilePendingEmpty).not.toHaveBeenCalled();
  });

  it.each(["active", "trialing"] as const)(
    "rejects switching to the plan a %s team is already on",
    async (status) => {
      const deps = makeDeps();
      live({ status });

      await expect(
        new TeamPlanBillingService(deps).changePlan(TEAM_ID, "team"),
      ).rejects.toMatchObject({ status: httpStatus.CONFLICT, message: errors.CONFLICT });
      expect(deps.paddle.updateSubscription).not.toHaveBeenCalled();
      expect(mockRepositories.teamSubscription.update).not.toHaveBeenCalled();
    },
  );

  it("throws 409 for a subscription that is not self-serve", async () => {
    const deps = makeDeps();
    live({ plan: "enterprise" });

    await expect(
      new TeamPlanBillingService(deps).changePlan(TEAM_ID, "business"),
    ).rejects.toMatchObject({ status: httpStatus.CONFLICT, message: errors.CONFLICT });
  });
});

const TRIAL_END = new Date("2026-07-08T00:00:00.000Z");

describe("TeamPlanBillingService.changeInterval during a trial", () => {
  it("mirrors the trial end Paddle keeps after the switch", async () => {
    const deps = makeDeps();
    live({ status: "trialing" });
    deps.paddle.updateSubscription.mockResolvedValue({
      ...makeSummary(),
      currentPeriodEnd: TRIAL_END,
    });

    await new TeamPlanBillingService(deps).changeInterval(TEAM_ID, "year");

    expect(lastRecordedData()).toMatchObject({ currentPeriodEnd: TRIAL_END });
  });
});

describe("TeamPlanBillingService.changeInterval on an active subscription", () => {
  it("rejects the switch to monthly once a re-read shows the subscription already bills monthly", async () => {
    const deps = makeDeps();
    mockRepositories.teamSubscription.findByTeamId
      .mockResolvedValueOnce({ ...baseSubscription, billingInterval: "year" })
      .mockResolvedValueOnce({ ...baseSubscription, billingInterval: "month" });

    await expect(
      new TeamPlanBillingService(deps).changeInterval(TEAM_ID, "month"),
    ).rejects.toMatchObject({ status: httpStatus.CONFLICT, message: errors.CONFLICT });
    expect(mockRepositories.teamSubscription.updateWhilePendingEmpty).not.toHaveBeenCalled();
  });
});

describe("TeamPlanBillingService.changeInterval refusals", () => {
  it("throws 409 when the subscription is paused", async () => {
    const deps = makeDeps();
    live({ status: "paused" });

    await expect(
      new TeamPlanBillingService(deps).changeInterval(TEAM_ID, "year"),
    ).rejects.toMatchObject({ status: httpStatus.CONFLICT, message: errors.CONFLICT });
    expect(deps.paddle.updateSubscription).not.toHaveBeenCalled();
  });
});

describe("TeamPlanBillingService.cancel", () => {
  it("still writes the scheduled cancel when a newer webhook landed while Paddle was called", async () => {
    const deps = makeDeps();
    live();
    mockRepositories.teamSubscription.updateIfNoNewerEvent.mockResolvedValueOnce(false);

    await new TeamPlanBillingService(deps).cancel(TEAM_ID);

    expect(mockRepositories.teamSubscription.update).toHaveBeenCalledExactlyOnceWith("ts_1", {
      pendingPlan: null,
      pendingBillingInterval: null,
      pendingCancel: true,
      pendingEffectiveAt: PENDING_AT,
    });
  });

  it("falls back to the current period end when Paddle reports no scheduled change", async () => {
    const deps = makeDeps();
    live();
    deps.paddle.cancelSubscription.mockResolvedValue(makeSummary());

    await new TeamPlanBillingService(deps).cancel(TEAM_ID);

    expect(mockRepositories.teamSubscription.updateIfNoNewerEvent).toHaveBeenCalledWith(
      "ts_1",
      expect.any(Date),
      expect.objectContaining({ pendingEffectiveAt: baseSubscription.currentPeriodEnd }),
    );
  });

  it("maps a Paddle failure to 502 and reports it under the cancel phase", async () => {
    const deps = makeDeps();
    live();
    deps.paddle.cancelSubscription.mockRejectedValue(
      new PaddleProviderError("unavailable", "paddle down"),
    );

    await expect(new TeamPlanBillingService(deps).cancel(TEAM_ID)).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
    });
    expect(mockReportError).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ extra: { phase: "team_plan_cancel_paddle", kind: "unavailable" } }),
    );
    expect(mockRepositories.teamSubscription.update).not.toHaveBeenCalled();
    expect(mockRepositories.teamSubscription.updateIfNoNewerEvent).not.toHaveBeenCalled();
  });
});

describe("TeamPlanBillingService.clearPendingChange", () => {
  it("still clears the slot when a newer webhook landed while the cancel was taken back", async () => {
    const deps = makeDeps();
    live({ pendingCancel: true, pendingEffectiveAt: PENDING_AT });
    mockRepositories.teamSubscription.updateIfNoNewerEvent.mockResolvedValueOnce(false);

    await new TeamPlanBillingService(deps).clearPendingChange(TEAM_ID);

    expect(mockRepositories.teamSubscription.update).toHaveBeenCalledExactlyOnceWith(
      "ts_1",
      clearedSlot,
    );
  });
});

describe("TeamPlanBillingService.getPaymentMethodLink", () => {
  it("mints the link for a sales-managed plan, which is billed by the same card", async () => {
    const deps = makeDeps();
    live({ plan: "enterprise" });

    await expect(
      new TeamPlanBillingService(deps).getPaymentMethodLink(TEAM_ID, "u_1"),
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
      new TeamPlanBillingService(deps).getPaymentMethodLink(TEAM_ID, "u_1"),
    ).rejects.toMatchObject({ status: httpStatus.NOT_FOUND, message: errors.NOT_FOUND });
    expect(deps.paddle.getSubscription).not.toHaveBeenCalled();
  });

  it("throws 404 once the subscription has been canceled, since nothing is charged", async () => {
    const deps = makeDeps();
    live({ status: "canceled" });

    await expect(
      new TeamPlanBillingService(deps).getPaymentMethodLink(TEAM_ID, "u_1"),
    ).rejects.toMatchObject({ status: httpStatus.NOT_FOUND, message: errors.NOT_FOUND });
    expect(deps.paddle.createCustomerPortalSession).not.toHaveBeenCalled();
  });

  it("throws 404 when Paddle no longer holds the subscription the row points at", async () => {
    const deps = makeDeps();
    live();
    deps.paddle.getSubscription.mockResolvedValue(null);

    await expect(
      new TeamPlanBillingService(deps).getPaymentMethodLink(TEAM_ID, "u_1"),
    ).rejects.toMatchObject({ status: httpStatus.NOT_FOUND, message: errors.NOT_FOUND });
    expect(deps.paddle.createCustomerPortalSession).not.toHaveBeenCalled();
  });

  it("throws 502 when Paddle is not configured, before reading anything", async () => {
    const deps = makeDeps();
    live();
    deps.paddle.isConfigured.mockReturnValue(false);

    await expect(
      new TeamPlanBillingService(deps).getPaymentMethodLink(TEAM_ID, "u_1"),
    ).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
    });
    expect(deps.paddle.getSubscription).not.toHaveBeenCalled();
    expect(mockRepositories.teamSubscription.findByTeamId).not.toHaveBeenCalled();
    expect(mockRepositories.user.findById).not.toHaveBeenCalled();
  });

  it("maps a Paddle failure to 502 and reports it under the payment-method phase", async () => {
    const deps = makeDeps();
    live();
    deps.paddle.createCustomerPortalSession.mockRejectedValue(
      new PaddleProviderError("unavailable", "portal down"),
    );

    await expect(
      new TeamPlanBillingService(deps).getPaymentMethodLink(TEAM_ID, "u_1"),
    ).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
    });
    expect(mockReportError).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        extra: { phase: "team_plan_payment_method_paddle", kind: "unavailable" },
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
      new TeamPlanBillingService(deps).getPaymentMethodLink(TEAM_ID, "u_1"),
    ).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
    });
    expect(mockReportError).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        extra: { phase: "team_plan_payment_method_paddle", kind: "failed" },
      }),
    );
  });
});

const NOW = new Date("2026-07-31T23:15:00.000Z");
const ONE_HOUR_AHEAD = new Date("2026-08-01T00:15:00.000Z");
const AFTER_RENEWAL = new Date("2026-07-31T23:00:00.000Z");
const PERIOD_END = new Date("2026-09-01T00:00:00.000Z");

function due(...overrides: Array<Partial<TeamSubscription>>): TeamSubscription[] {
  const rows = overrides.map((override, index) => ({
    ...baseSubscription,
    id: `ts_${index + 1}`,
    teamId: `t_${index + 1}`,
    paddleSubscriptionId: `sub_${index + 1}`,
    pendingEffectiveAt: baseSubscription.currentPeriodEnd,
    ...override,
  }));

  mockRepositories.teamSubscription.listDuePendingChanges.mockResolvedValue(rows);
  mockRepositories.teamSubscription.findByTeamId.mockImplementation((teamId) =>
    Promise.resolve(rows.find((row) => row.teamId === teamId) ?? null),
  );

  return rows;
}

const switchToMonthly: Partial<TeamSubscription> = {
  billingInterval: "year",
  pendingBillingInterval: "month",
};

describe("TeamPlanBillingService.applyDuePendingChanges", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("swaps a downgrade due before the renewal to the target's standard price, unbilled", async () => {
    const deps = makeDeps();
    deps.paddle.updateSubscription.mockResolvedValue({
      ...makeSummary(),
      currentPeriodStart: baseSubscription.currentPeriodStart,
      currentPeriodEnd: baseSubscription.currentPeriodEnd,
    });
    due({ plan: "business", pendingPlan: "team" });

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(mockGetPriceId).toHaveBeenCalledExactlyOnceWith({
      plan: "team",
      interval: "month",
      variant: "standard",
    });
    expect(deps.paddle.updateSubscription).toHaveBeenCalledExactlyOnceWith("sub_1", {
      priceId: "pri_team",
      prorationBillingMode: "do_not_bill",
    });
    expect(
      mockRepositories.teamSubscription.updateWhilePendingFilled,
    ).toHaveBeenCalledExactlyOnceWith("ts_1", clearedSlot);
    expect(mockRepositories.teamSubscription.updateIfNoNewerEvent).toHaveBeenCalledExactlyOnceWith(
      "ts_1",
      NOW,
      {
        plan: "team",
        billingInterval: "month",
        lastPaddleEventAt: NOW,
        currentPeriodStart: baseSubscription.currentPeriodStart,
        currentPeriodEnd: baseSubscription.currentPeriodEnd,
      },
    );
  });

  it("claims the applied change by clearing the slot before it writes the new plan", async () => {
    const deps = makeDeps();
    due({ plan: "business", pendingPlan: "team" });

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    const claimOrder =
      mockRepositories.teamSubscription.updateWhilePendingFilled.mock.invocationCallOrder[0] ?? 0;
    const recordOrder =
      mockRepositories.teamSubscription.updateIfNoNewerEvent.mock.invocationCallOrder[0] ?? 0;
    expect(claimOrder).toBeGreaterThan(0);
    expect(claimOrder).toBeLessThan(recordOrder);
  });

  it("prorates a downgrade the cron reaches only after the renewal billed the old plan", async () => {
    const deps = makeDeps();
    deps.paddle.updateSubscription.mockResolvedValue({
      ...makeSummary(),
      currentPeriodStart: AFTER_RENEWAL,
      currentPeriodEnd: PERIOD_END,
    });
    due({ plan: "business", pendingPlan: "team", pendingEffectiveAt: AFTER_RENEWAL });

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(deps.paddle.updateSubscription).toHaveBeenCalledExactlyOnceWith("sub_1", {
      priceId: "pri_team",
      prorationBillingMode: "prorated_immediately",
    });
    expect(mockRepositories.teamSubscription.updateIfNoNewerEvent).toHaveBeenLastCalledWith(
      "ts_1",
      NOW,
      expect.objectContaining({
        plan: "team",
        currentPeriodStart: AFTER_RENEWAL,
        currentPeriodEnd: PERIOD_END,
      }),
    );
  });

  it("keeps the annual cycle for a downgrade scheduled on an annual subscription", async () => {
    const deps = makeDeps();
    due({ plan: "business", billingInterval: "year", pendingPlan: "team" });

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(deps.paddle.updateSubscription).toHaveBeenCalledExactlyOnceWith("sub_1", {
      priceId: "pri_team_year",
      prorationBillingMode: "do_not_bill",
    });
    expect(mockRepositories.teamSubscription.updateIfNoNewerEvent).toHaveBeenLastCalledWith(
      "ts_1",
      NOW,
      expect.objectContaining({ plan: "team", billingInterval: "year" }),
    );
  });

  it("switches a due annual subscription to the plan's monthly standard price", async () => {
    const deps = makeDeps();
    due(switchToMonthly);

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(mockGetPriceId).toHaveBeenCalledExactlyOnceWith({
      plan: "team",
      interval: "month",
      variant: "standard",
    });
    expect(mockRepositories.teamSubscription.updateIfNoNewerEvent).toHaveBeenCalledExactlyOnceWith(
      "ts_1",
      NOW,
      {
        plan: "team",
        billingInterval: "month",
        lastPaddleEventAt: NOW,
        currentPeriodStart: baseSubscription.currentPeriodStart,
        currentPeriodEnd: baseSubscription.currentPeriodEnd,
      },
    );
  });

  it("bills a switch to monthly prorated even before the renewal, so the new month is paid", async () => {
    const deps = makeDeps();
    due(switchToMonthly);

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(deps.paddle.updateSubscription).toHaveBeenCalledExactlyOnceWith("sub_1", {
      priceId: "pri_team",
      prorationBillingMode: "prorated_immediately",
    });
  });

  it("applies a cycle switch without a fit check, even for a team over its plan's caps", async () => {
    const deps = makeDeps();
    mockMembers(6);
    due(switchToMonthly);

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(mockRepositories.teamMember.countForTeam).not.toHaveBeenCalled();
    expect(deps.paddle.updateSubscription).toHaveBeenCalledTimes(1);
    expect(mockRepositories.teamSubscription.update).not.toHaveBeenCalled();
  });

  it("drops a downgrade whose member cap the team has outgrown and keeps its plan", async () => {
    const deps = makeDeps();
    mockMembers(6);
    due({ plan: "business", pendingPlan: "team" });

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(deps.paddle.updateSubscription).not.toHaveBeenCalled();
    expect(mockRepositories.teamSubscription.updateWhilePendingFilled).not.toHaveBeenCalled();
    expect(mockRepositories.teamSubscription.updateIfUnchanged).toHaveBeenCalledExactlyOnceWith(
      "ts_1",
      baseSubscription.updatedAt,
      clearedSlot,
    );
  });

  it("reports a dropped downgrade to error tracking and emails the owner that it didn't apply", async () => {
    const deps = makeDeps();
    mockMembers(6);
    due({ plan: "business", pendingPlan: "team" });

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(mockReportError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "Scheduled downgrade dropped: the team does not fit the plan",
      }),
      {
        extra: {
          phase: "team_plan_pending_drop",
          teamId: "t_1",
          paddleSubscriptionId: "sub_1",
          plan: "team",
          currentPlan: "business",
        },
      },
    );
    expect(mockRepositories.team.findById).toHaveBeenCalledWith("t_1");
    expect(mockRepositories.teamMember.findOwnerWithUser).toHaveBeenCalledWith("t_1");
    expect(deps.sendDowngradeDroppedEmail).toHaveBeenCalledExactlyOnceWith({
      toEmail: "owner@example.com",
      teamName: "Alpha",
      teamSlug: "alpha",
      plan: "team",
      currentPlan: "business",
      effectiveAt: baseSubscription.currentPeriodEnd,
    });
  });

  it("neither reports nor emails a drop another overlapping run already made", async () => {
    const deps = makeDeps();
    mockMembers(6);
    due({ plan: "business", pendingPlan: "team" });
    mockRepositories.teamSubscription.updateIfUnchanged.mockResolvedValueOnce(false);

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(mockReportError).not.toHaveBeenCalled();
    expect(deps.sendDowngradeDroppedEmail).not.toHaveBeenCalled();
  });

  it.each([
    { missing: "team", setup: () => mockRepositories.team.findById.mockResolvedValue(null) },
    {
      missing: "owner",
      setup: () => mockRepositories.teamMember.findOwnerWithUser.mockResolvedValue(null),
    },
  ])(
    "still reports a dropped downgrade but emails nobody when the $missing is gone",
    async ({ setup }) => {
      const deps = makeDeps();
      mockMembers(6);
      due({ plan: "business", pendingPlan: "team" });
      setup();

      await new TeamPlanBillingService(deps).applyDuePendingChanges();

      expect(mockReportError).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          extra: expect.objectContaining({ phase: "team_plan_pending_drop" }),
        }),
      );
      expect(deps.sendDowngradeDroppedEmail).not.toHaveBeenCalled();
    },
  );

  it("reports a failed drop email under the run's own phase and keeps the slot cleared", async () => {
    const deps = makeDeps();
    mockMembers(6);
    due({ plan: "business", pendingPlan: "team" });
    deps.sendDowngradeDroppedEmail.mockRejectedValueOnce(new Error("resend down"));

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(mockRepositories.teamSubscription.updateIfUnchanged).toHaveBeenCalledWith(
      "ts_1",
      baseSubscription.updatedAt,
      clearedSlot,
    );
    expect(mockReportError).toHaveBeenCalledWith(
      expect.objectContaining({ message: "resend down" }),
      expect.objectContaining({
        extra: expect.objectContaining({ phase: "team_plan_pending_apply" }),
      }),
    );
  });

  it.each([
    [
      "whose slot the owner cleared while the batch was running",
      { ...baseSubscription, pendingPlan: null, pendingEffectiveAt: null },
    ],
    ["that is gone by the time it is re-read", null],
  ])("does nothing for a row %s", async (_case, reread) => {
    const deps = makeDeps();
    due({ pendingPlan: "solo" });
    mockRepositories.teamSubscription.findByTeamId.mockResolvedValue(reread);

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(deps.paddle.updateSubscription).not.toHaveBeenCalled();
    expect(mockRepositories.teamSubscription.update).not.toHaveBeenCalled();
    expect(mockRepositories.teamSubscription.updateIfUnchanged).not.toHaveBeenCalled();
    expect(mockRepositories.teamSubscription.updateWhilePendingFilled).not.toHaveBeenCalled();
  });

  it("writes the scheduled plan before Paddle hears of it, so adds meet its smaller caps", async () => {
    const deps = makeDeps();
    due({ plan: "business", pendingPlan: "team" });

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    const pinned = mockRepositories.teamSubscription.updateIfUnchanged.mock;
    expect(pinned.calls[0]).toEqual(["ts_1", baseSubscription.updatedAt, { plan: "team" }]);
    expect(pinned.invocationCallOrder[0]).toBeLessThan(
      deps.paddle.updateSubscription.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("leaves Paddle alone when an overlapping run or the owner changed the row before the pin", async () => {
    const deps = makeDeps();
    due({ plan: "business", pendingPlan: "team" });
    mockRepositories.teamSubscription.updateIfUnchanged.mockResolvedValueOnce(false);

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(deps.paddle.updateSubscription).not.toHaveBeenCalled();
    expect(mockRepositories.teamSubscription.update).not.toHaveBeenCalled();
    expect(mockRepositories.teamSubscription.updateWhilePendingFilled).not.toHaveBeenCalled();
  });

  it("restores the plan, unbilled, when the team outgrew the scheduled plan while Paddle switched it", async () => {
    const deps = makeDeps();
    due({ plan: "business", pendingPlan: "team" });
    mockRepositories.teamMember.countForTeam.mockResolvedValueOnce(1).mockResolvedValueOnce(6);

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(deps.paddle.updateSubscription).toHaveBeenNthCalledWith(1, "sub_1", {
      priceId: "pri_team",
      prorationBillingMode: "do_not_bill",
    });
    expect(deps.paddle.updateSubscription).toHaveBeenNthCalledWith(2, "sub_1", {
      priceId: "pri_business",
      prorationBillingMode: "do_not_bill",
    });
    expect(lastRecordedData()).toMatchObject({
      plan: "business",
      billingInterval: "month",
      lastPaddleEventAt: NOW,
    });
  });

  it("reports and emails a downgrade it restored because the team no longer fit after applying", async () => {
    const deps = makeDeps();
    due({ plan: "business", pendingPlan: "team" });
    mockRepositories.teamMember.countForTeam.mockResolvedValueOnce(1).mockResolvedValueOnce(6);

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(mockReportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        extra: expect.objectContaining({
          phase: "team_plan_pending_drop",
          plan: "team",
          currentPlan: "business",
        }),
      }),
    );
    expect(deps.sendDowngradeDroppedEmail).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ plan: "team", currentPlan: "business" }),
    );
    const restoreOrder = deps.paddle.updateSubscription.mock.invocationCallOrder[1] ?? 0;
    const emailOrder = deps.sendDowngradeDroppedEmail.mock.invocationCallOrder[0] ?? 0;
    expect(restoreOrder).toBeLessThan(emailOrder);
  });

  it("neither reports a drop nor emails when the applied downgrade still fits", async () => {
    const deps = makeDeps();
    due({ plan: "business", pendingPlan: "team" });

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(mockReportError).not.toHaveBeenCalled();
    expect(deps.sendDowngradeDroppedEmail).not.toHaveBeenCalled();
    expect(deps.paddle.updateSubscription).toHaveBeenCalledTimes(1);
  });

  it("restores the plan prorated when a post-renewal downgrade turns out too small", async () => {
    const deps = makeDeps();
    due({ plan: "business", pendingPlan: "team", pendingEffectiveAt: AFTER_RENEWAL });
    mockRepositories.teamMember.countForTeam.mockResolvedValueOnce(1).mockResolvedValueOnce(6);

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(deps.paddle.updateSubscription).toHaveBeenNthCalledWith(2, "sub_1", {
      priceId: "pri_business",
      prorationBillingMode: "prorated_immediately",
    });
  });

  it("restores the current plan's standard price when the owner clears the slot mid-flight", async () => {
    const deps = makeDeps();
    due({ plan: "business", pendingPlan: "team" });
    mockRepositories.teamSubscription.updateWhilePendingFilled.mockResolvedValueOnce(false);

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(deps.paddle.updateSubscription).toHaveBeenNthCalledWith(1, "sub_1", {
      priceId: "pri_team",
      prorationBillingMode: "do_not_bill",
    });
    expect(deps.paddle.updateSubscription).toHaveBeenNthCalledWith(2, "sub_1", {
      priceId: "pri_business",
      prorationBillingMode: "do_not_bill",
    });
    expect(mockRepositories.teamSubscription.updateIfNoNewerEvent).toHaveBeenCalledExactlyOnceWith(
      "ts_1",
      NOW,
      {
        plan: "business",
        billingInterval: "month",
        lastPaddleEventAt: NOW,
        currentPeriodStart: baseSubscription.currentPeriodStart,
        currentPeriodEnd: baseSubscription.currentPeriodEnd,
      },
    );
    expect(mockReportError).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Pending change was cleared while it was being applied" }),
      {
        extra: {
          phase: "team_plan_pending_restore",
          teamId: "t_1",
          paddleSubscriptionId: "sub_1",
        },
      },
    );
  });

  it("neither reports a drop nor emails when it restores a change the owner cleared mid-flight", async () => {
    const deps = makeDeps();
    due({ plan: "business", pendingPlan: "team" });
    mockRepositories.teamSubscription.updateWhilePendingFilled.mockResolvedValueOnce(false);

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(deps.sendDowngradeDroppedEmail).not.toHaveBeenCalled();
    expect(mockReportError).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        extra: expect.objectContaining({ phase: "team_plan_pending_drop" }),
      }),
    );
  });

  it("puts the annual price back, prorated, when the owner clears a switch to monthly mid-flight", async () => {
    const deps = makeDeps();
    due(switchToMonthly);
    mockRepositories.teamSubscription.updateWhilePendingFilled.mockResolvedValueOnce(false);

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(deps.paddle.updateSubscription).toHaveBeenNthCalledWith(2, "sub_1", {
      priceId: "pri_team_year",
      prorationBillingMode: "prorated_immediately",
    });
    expect(mockRepositories.teamSubscription.updateIfNoNewerEvent).toHaveBeenCalledExactlyOnceWith(
      "ts_1",
      NOW,
      expect.objectContaining({ plan: "team", billingInterval: "year" }),
    );
  });

  it("drops the schedule of a subscription no longer on a self-serve plan", async () => {
    const deps = makeDeps();
    due({ plan: "enterprise", pendingPlan: "solo" });

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(deps.paddle.updateSubscription).not.toHaveBeenCalled();
    expect(mockRepositories.teamSubscription.updateIfUnchanged).toHaveBeenCalledWith(
      "ts_1",
      baseSubscription.updatedAt,
      clearedSlot,
    );
  });

  it("reports a due change Paddle holds no standard price for, and leaves the row", async () => {
    const deps = makeDeps();
    due({ plan: "business", pendingPlan: "team" });
    mockGetPriceId.mockResolvedValue(undefined);

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(deps.paddle.updateSubscription).not.toHaveBeenCalled();
    expect(mockRepositories.teamSubscription.updateWhilePendingFilled).not.toHaveBeenCalled();
    expect(mockReportError).toHaveBeenCalledWith(
      expect.objectContaining({ name: "PaddleProviderError" }),
      expect.objectContaining({
        extra: expect.objectContaining({ phase: "team_plan_pending_apply" }),
      }),
    );
  });

  it("leaves a switch to monthly in place for the next run when Paddle refuses it", async () => {
    const deps = makeDeps();
    deps.paddle.updateSubscription.mockRejectedValue(
      new PaddleProviderError("unavailable", "subscription_locked_renewal"),
    );
    due(switchToMonthly);

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(mockRepositories.teamSubscription.update).toHaveBeenCalledExactlyOnceWith("ts_1", {
      plan: "team",
    });
    expect(mockRepositories.teamSubscription.updateIfUnchanged).toHaveBeenCalledTimes(1);
    expect(mockRepositories.teamSubscription.updateWhilePendingFilled).not.toHaveBeenCalled();
    expect(mockReportError).toHaveBeenCalledWith(
      expect.objectContaining({ name: "PaddleProviderError" }),
      expect.objectContaining({
        extra: expect.objectContaining({ phase: "team_plan_pending_apply" }),
      }),
    );
  });

  it("leaves the billing period alone when Paddle answers without one", async () => {
    const deps = makeDeps();
    deps.paddle.updateSubscription.mockResolvedValue({
      ...makeSummary(),
      currentPeriodStart: null,
      currentPeriodEnd: null,
    });
    due({ pendingPlan: "solo" });

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(mockRepositories.teamSubscription.updateIfNoNewerEvent).toHaveBeenCalledWith(
      "ts_1",
      NOW,
      {
        plan: "solo",
        billingInterval: "month",
        lastPaddleEventAt: NOW,
      },
    );
  });

  it.each(["canceled", "paused"] as const)(
    "drops the schedule of a subscription that is %s",
    async (status) => {
      const deps = makeDeps();
      due({ status, pendingPlan: "solo" });

      await new TeamPlanBillingService(deps).applyDuePendingChanges();

      expect(deps.paddle.updateSubscription).not.toHaveBeenCalled();
      expect(mockRepositories.teamSubscription.updateIfUnchanged).toHaveBeenCalledWith(
        "ts_1",
        baseSubscription.updatedAt,
        clearedSlot,
      );
    },
  );

  it("drops a schedule that names neither a plan nor a cycle to switch to", async () => {
    const deps = makeDeps();
    due({ pendingPlan: null, pendingBillingInterval: null });

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(deps.paddle.updateSubscription).not.toHaveBeenCalled();
    expect(mockRepositories.teamSubscription.updateIfUnchanged).toHaveBeenCalledWith(
      "ts_1",
      baseSubscription.updatedAt,
      clearedSlot,
    );
  });

  it("drops a schedule whose target has no self-serve price to swap to", async () => {
    const deps = makeDeps();
    due({ pendingPlan: "enterprise" });

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(deps.paddle.updateSubscription).not.toHaveBeenCalled();
    expect(mockRepositories.teamSubscription.updateIfUnchanged).toHaveBeenCalledWith(
      "ts_1",
      baseSubscription.updatedAt,
      clearedSlot,
    );
  });

  it("neither reports nor emails a schedule it drops for not naming a self-serve change", async () => {
    const deps = makeDeps();
    due({ pendingPlan: "enterprise" });

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(mockReportError).not.toHaveBeenCalled();
    expect(deps.sendDowngradeDroppedEmail).not.toHaveBeenCalled();
  });

  it("reports a failed row and keeps applying the rest of the cycle", async () => {
    const deps = makeDeps();
    deps.paddle.updateSubscription
      .mockRejectedValueOnce(new PaddleProviderError("unavailable", "paddle down"))
      .mockResolvedValueOnce(makeSummary());
    due({ pendingPlan: "solo" }, { plan: "business", pendingPlan: "team" });

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(mockReportError).toHaveBeenCalledWith(expect.any(Error), {
      extra: {
        phase: "team_plan_pending_apply",
        teamId: TEAM_ID,
        paddleSubscriptionId: "sub_1",
      },
    });
    expect(mockRepositories.teamSubscription.update).toHaveBeenCalledExactlyOnceWith("ts_1", {
      plan: "team",
    });
    const pinnedFirstRow = mockRepositories.teamSubscription.updateIfUnchanged.mock.calls
      .filter(([id]) => id === "ts_1")
      .map(([, , data]) => data);
    expect(pinnedFirstRow).toEqual([{ plan: "solo" }]);
    expect(
      mockRepositories.teamSubscription.updateWhilePendingFilled,
    ).toHaveBeenCalledExactlyOnceWith("ts_2", clearedSlot);
    expect(mockRepositories.teamSubscription.updateIfNoNewerEvent).toHaveBeenLastCalledWith(
      "ts_2",
      NOW,
      expect.objectContaining({ plan: "team" }),
    );
  });
});

const CANCEL_DUE_AT = new Date("2026-07-31T23:00:00.000Z");

function canceledSummary(): PaddleSubscriptionSummary {
  return {
    ...makeSummary(),
    status: "canceled",
    priceId: "pri_team",
    currentPeriodStart: new Date("2026-07-01T00:00:00.000Z"),
    currentPeriodEnd: CANCEL_DUE_AT,
  };
}

describe("TeamPlanBillingService.applyDuePendingChanges for a pending cancellation", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("leaves a cancellation that is not due yet for a later run", async () => {
    const deps = makeDeps();
    due({ pendingCancel: true, pendingEffectiveAt: ONE_HOUR_AHEAD });

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(deps.paddle.getSubscription).not.toHaveBeenCalled();
    expect(deps.cancelTeamSubscription).not.toHaveBeenCalled();
    expect(mockRepositories.teamSubscription.updateIfUnchanged).not.toHaveBeenCalled();
  });

  it("never swaps the price of a subscription whose cancellation is pending", async () => {
    const deps = makeDeps();
    due({ pendingCancel: true, pendingEffectiveAt: CANCEL_DUE_AT });

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(deps.paddle.updateSubscription).not.toHaveBeenCalled();
    expect(mockGetPriceId).not.toHaveBeenCalled();
  });

  it("restricts the team as the lost cancel webhook would once Paddle shows it canceled", async () => {
    const deps = makeDeps();
    deps.paddle.getSubscription.mockResolvedValue(canceledSummary());
    due({ pendingCancel: true, pendingEffectiveAt: CANCEL_DUE_AT });

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(deps.paddle.getSubscription).toHaveBeenCalledExactlyOnceWith("sub_1");
    expect(deps.cancelTeamSubscription).toHaveBeenCalledExactlyOnceWith({
      paddleEventId: "reconcile:ts_1",
      occurredAt: NOW,
      paddleSubscriptionId: "sub_1",
      customerId: CUSTOMER_ID,
      teamId: "t_1",
      priceId: "pri_team",
      status: "canceled",
      currentPeriodStart: new Date("2026-07-01T00:00:00.000Z"),
      currentPeriodEnd: CANCEL_DUE_AT,
      cancelEffectiveAt: null,
    });
    expect(mockRepositories.teamSubscription.updateIfUnchanged).not.toHaveBeenCalled();
  });

  it("clears a due cancellation that was taken back in Paddle", async () => {
    const deps = makeDeps();
    deps.paddle.getSubscription.mockResolvedValue(makeSummary(null));
    due({ pendingCancel: true, pendingEffectiveAt: CANCEL_DUE_AT });

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(mockRepositories.teamSubscription.updateIfUnchanged).toHaveBeenCalledExactlyOnceWith(
      "ts_1",
      baseSubscription.updatedAt,
      clearedSlot,
    );
    expect(deps.cancelTeamSubscription).not.toHaveBeenCalled();
  });

  it("leaves a due cancellation Paddle still has scheduled for a later run", async () => {
    const deps = makeDeps();
    deps.paddle.getSubscription.mockResolvedValue(makeSummary({ effectiveAt: CANCEL_DUE_AT }));
    due({ pendingCancel: true, pendingEffectiveAt: CANCEL_DUE_AT });

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(deps.cancelTeamSubscription).not.toHaveBeenCalled();
    expect(mockRepositories.teamSubscription.updateIfUnchanged).not.toHaveBeenCalled();
  });

  it("reports a due cancellation Paddle holds no subscription for, and leaves the row", async () => {
    const deps = makeDeps();
    deps.paddle.getSubscription.mockResolvedValue(null);
    due({ pendingCancel: true, pendingEffectiveAt: CANCEL_DUE_AT });

    await new TeamPlanBillingService(deps).applyDuePendingChanges();

    expect(mockReportError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "Paddle holds no subscription for a cancellation that is due",
      }),
      {
        extra: {
          phase: "team_plan_pending_apply",
          teamId: "t_1",
          paddleSubscriptionId: "sub_1",
        },
      },
    );
    expect(deps.cancelTeamSubscription).not.toHaveBeenCalled();
    expect(mockRepositories.teamSubscription.updateIfUnchanged).not.toHaveBeenCalled();
  });
});
