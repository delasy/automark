import type { Prisma, PrismaClient, TeamMember, TeamSubscription } from "@huglead/db";
import type { ServerAnalyticsEventName } from "@huglead/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanSelection } from "../../../src/lib/payments/paddle-price-catalog.js";
import type {
  PaddleSubscriptionSummary,
  PaddleTransactionSummary,
} from "../../../src/lib/payments/paddle-provider.js";
import type { PosthogCapture, ResolvePosthogCapture } from "../../../src/lib/posthog.js";
import type {
  ApplyTeamSubscriptionInput,
  TeamSubscriptionSyncDeps,
} from "../../../src/services/team-subscription-sync.service.js";

type CapturePosthogEvent = (
  event: ServerAnalyticsEventName,
  resolve: ResolvePosthogCapture<ServerAnalyticsEventName>,
) => void;

const TEAM_ID = "22222222-2222-4222-8222-222222222222";
const CUSTOMER_ID = "ctm_buyer";
const TEAM_PRICE_ID = "pri_team";
const BUSINESS_PRICE_ID = "pri_business";

const selectionsByPriceId: ReadonlyMap<string, PlanSelection> = new Map<string, PlanSelection>([
  [TEAM_PRICE_ID, { plan: "team", interval: "month" }],
  [BUSINESS_PRICE_ID, { plan: "business", interval: "month" }],
]);

const { mockPrisma, mockTx, mockRepositories, mockReportError, mockGetPlanSelectionForPriceId } =
  await vi.hoisted(async () => {
    const { mockDeep } = await import("vitest-mock-extended");

    return {
      mockPrisma: mockDeep<PrismaClient>(),
      mockTx: mockDeep<Prisma.TransactionClient>(),
      mockRepositories: {
        team: { findById: vi.fn<(teamId: string, tx?: unknown) => Promise<unknown>>() },
        teamMember: {
          findOwnerByPaddleCustomerId:
            vi.fn<(teamId: string, paddleCustomerId: string) => Promise<unknown>>(),
        },
        teamSubscription: {
          create: vi.fn<(data: unknown, tx?: unknown) => Promise<unknown>>(),
          findByPaddleSubscriptionId: vi.fn<(id: string) => Promise<unknown>>(),
          findByTeamId: vi.fn<(teamId: string, tx?: unknown) => Promise<unknown>>(),
          updateIfStatusAndEventNewer:
            vi.fn<
              (
                id: string,
                fromStatus: string,
                occurredAt: Date,
                data: unknown,
                tx?: unknown,
              ) => Promise<boolean>
            >(),
        },
      },
      mockReportError: vi.fn(),
      mockGetPlanSelectionForPriceId:
        vi.fn<(priceId: string) => Promise<PlanSelection | undefined>>(),
    };
  });

const {
  mockRunSequential,
  mockCapturePosthogEvent,
  mockClaimOnce,
  mockReadClaim,
  mockReleaseClaim,
} = vi.hoisted(() => ({
  mockRunSequential: vi.fn<(run: (tx: unknown) => Promise<unknown>) => Promise<unknown>>(),
  mockCapturePosthogEvent: vi.fn<CapturePosthogEvent>(),
  mockClaimOnce: vi.fn<(key: string, ttlMs: number) => Promise<boolean>>(),
  mockReadClaim: vi.fn<(key: string) => Promise<string | null>>(),
  mockReleaseClaim: vi.fn<(key: string) => Promise<void>>(),
}));

vi.mock("@huglead/db", () => ({
  prisma: mockPrisma,
  repositories: mockRepositories,
  runNonAtomicSequence: mockRunSequential,
}));
vi.mock("../../../src/lib/error-reporting.js", () => ({ reportError: mockReportError }));
vi.mock("../../../src/lib/payments/paddle-price-catalog.js", () => ({
  planPriceCatalog: { getPlanSelectionForPriceId: mockGetPlanSelectionForPriceId },
}));
vi.mock("../../../src/lib/posthog.js", () => ({ capturePosthogEvent: mockCapturePosthogEvent }));
vi.mock("../../../src/lib/claims.js", () => ({
  claimOnce: mockClaimOnce,
  readClaim: mockReadClaim,
  releaseClaim: mockReleaseClaim,
}));

const { TeamSubscriptionSyncService } =
  await import("../../../src/services/team-subscription-sync.service.js");

const PERIOD_START = new Date("2026-07-01T00:00:00.000Z");
const PERIOD_END = new Date("2026-08-01T00:00:00.000Z");
const OCCURRED_AT = new Date("2026-07-05T10:00:00.000Z");

const existingRow: TeamSubscription = {
  id: "ts_1",
  teamId: TEAM_ID,
  plan: "team",
  paddleSubscriptionId: "sub_1",
  status: "active",
  currentPeriodStart: PERIOD_START,
  currentPeriodEnd: PERIOD_END,
  billingInterval: "month",
  pendingPlan: null,
  pendingBillingInterval: null,
  pendingCancel: false,
  pendingEffectiveAt: null,
  lastPaddleEventAt: new Date("2026-07-02T00:00:00.000Z"),
  createdAt: PERIOD_START,
  updatedAt: PERIOD_START,
};

const owner: Pick<TeamMember, "id" | "teamId" | "userId" | "role"> = {
  id: "tm_1",
  teamId: TEAM_ID,
  userId: "u_1",
  role: "owner",
};

function input(overrides: Partial<ApplyTeamSubscriptionInput> = {}): ApplyTeamSubscriptionInput {
  return {
    paddleEventId: "evt_1",
    occurredAt: OCCURRED_AT,
    paddleSubscriptionId: "sub_1",
    customerId: CUSTOMER_ID,
    teamId: TEAM_ID,
    priceId: TEAM_PRICE_ID,
    status: "active",
    currentPeriodStart: PERIOD_START,
    currentPeriodEnd: PERIOD_END,
    cancelEffectiveAt: null,
    ...overrides,
  };
}

const CANCELED_SUMMARY: PaddleSubscriptionSummary = {
  customerId: CUSTOMER_ID,
  status: "canceled",
  priceId: TEAM_PRICE_ID,
  currentPeriodStart: null,
  currentPeriodEnd: null,
  scheduledChange: null,
};

const LIVE_SUMMARY: PaddleSubscriptionSummary = {
  customerId: CUSTOMER_ID,
  status: "active",
  priceId: TEAM_PRICE_ID,
  currentPeriodStart: PERIOD_START,
  currentPeriodEnd: PERIOD_END,
  scheduledChange: null,
};

const mockCancelSubscriptionImmediately =
  vi.fn<TeamSubscriptionSyncDeps["paddle"]["cancelSubscriptionImmediately"]>();
const mockGetSubscription = vi.fn<TeamSubscriptionSyncDeps["paddle"]["getSubscription"]>();
const mockListPaidTransactions =
  vi.fn<TeamSubscriptionSyncDeps["paddle"]["listPaidTransactions"]>();
const mockRefundTransaction = vi.fn<TeamSubscriptionSyncDeps["paddle"]["refundTransaction"]>();

function makeService() {
  return new TeamSubscriptionSyncService({
    paddle: {
      cancelSubscriptionImmediately: mockCancelSubscriptionImmediately,
      getSubscription: mockGetSubscription,
      listPaidTransactions: mockListPaidTransactions,
      refundTransaction: mockRefundTransaction,
    },
  });
}

function firstSyncData(overrides: Record<string, unknown> = {}) {
  return {
    teamId: TEAM_ID,
    paddleSubscriptionId: "sub_1",
    plan: "team",
    billingInterval: "month",
    status: "active",
    currentPeriodStart: PERIOD_START,
    currentPeriodEnd: PERIOD_END,
    lastPaddleEventAt: OCCURRED_AT,
    pendingPlan: null,
    pendingBillingInterval: null,
    pendingCancel: false,
    pendingEffectiveAt: null,
    ...overrides,
  };
}

function reportedMessages(): unknown[] {
  return mockReportError.mock.calls.map(([err]) => (err instanceof Error ? err.message : err));
}

const OTHER_TEAM_ID = "33333333-3333-4333-8333-333333333333";
const ONE_DAY_MS = 86_400_000;

function capturedEvents(): ServerAnalyticsEventName[] {
  return mockCapturePosthogEvent.mock.calls.map(([event]) => event);
}

function capturedResolver(): ResolvePosthogCapture<ServerAnalyticsEventName> {
  const resolve = mockCapturePosthogEvent.mock.calls[0]?.[1];

  if (resolve === undefined) {
    throw new Error("capturePosthogEvent was not called");
  }

  return resolve;
}

async function resolveCapture(): Promise<PosthogCapture<ServerAnalyticsEventName> | null> {
  return capturedResolver()();
}

function stubStoredSubscription(overrides: Partial<TeamSubscription> = {}): void {
  mockRepositories.teamSubscription.findByPaddleSubscriptionId.mockResolvedValueOnce({
    ...existingRow,
    ...overrides,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetPlanSelectionForPriceId.mockImplementation((priceId) =>
    Promise.resolve(selectionsByPriceId.get(priceId)),
  );
  mockRepositories.teamMember.findOwnerByPaddleCustomerId.mockResolvedValue(owner);
  mockRepositories.team.findById.mockResolvedValue({ id: TEAM_ID });
  mockRepositories.teamSubscription.findByPaddleSubscriptionId.mockResolvedValue(null);
  mockRepositories.teamSubscription.findByTeamId.mockResolvedValue(null);
  mockRepositories.teamSubscription.updateIfStatusAndEventNewer.mockResolvedValue(true);
  mockRunSequential.mockImplementation(async (callback) => callback(mockTx));
  mockClaimOnce.mockResolvedValue(true);
  mockCancelSubscriptionImmediately.mockResolvedValue(CANCELED_SUMMARY);
  mockGetSubscription.mockResolvedValue(LIVE_SUMMARY);
  mockListPaidTransactions.mockResolvedValue([]);
  mockRefundTransaction.mockResolvedValue(undefined);
  mockReadClaim.mockResolvedValue(null);
  mockReleaseClaim.mockResolvedValue(undefined);
  mockRepositories.teamSubscription.create.mockResolvedValue(existingRow);
});

describe("TeamSubscriptionSyncService.apply on a new subscription", () => {
  it("creates the row from the checkout custom data and activates the plan", async () => {
    await makeService().apply(input({ paddleSubscriptionId: "sub_new" }));

    expect(mockRepositories.teamSubscription.create).toHaveBeenCalledExactlyOnceWith(
      firstSyncData({ paddleSubscriptionId: "sub_new" }),
      mockTx,
    );
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("mirrors a scheduled cancel that already exists on the created subscription", async () => {
    const effectiveAt = new Date("2026-08-01T00:00:00.000Z");

    await makeService().apply(input({ cancelEffectiveAt: effectiveAt }));

    expect(mockRepositories.teamSubscription.create).toHaveBeenCalledWith(
      expect.objectContaining({ pendingCancel: true, pendingEffectiveAt: effectiveAt }),
      mockTx,
    );
  });

  it("fails the delivery when the subscription carries no price at all", async () => {
    await expect(makeService().apply(input({ priceId: null }))).rejects.toThrow(
      "Paddle subscription price maps to no configured plan",
    );

    expect(mockRepositories.teamSubscription.create).not.toHaveBeenCalled();
    expect(mockGetPlanSelectionForPriceId).not.toHaveBeenCalled();
  });

  it("drops a canceled snapshot whose price maps to no plan, since there is nothing to bill", async () => {
    await makeService().apply(input({ status: "canceled", priceId: "pri_unknown" }));

    expect(mockRepositories.teamSubscription.create).not.toHaveBeenCalled();
    expect(mockGetSubscription).not.toHaveBeenCalled();
    expect(reportedMessages()).toEqual(["Paddle subscription price maps to no configured plan"]);
  });

  it("leaves a late event for an older subscription stray when the team's canceled row is newer", async () => {
    mockRepositories.teamSubscription.findByTeamId.mockResolvedValueOnce({
      ...existingRow,
      status: "canceled",
      lastPaddleEventAt: new Date("2026-07-06T00:00:00.000Z"),
    });

    await makeService().apply(input({ paddleSubscriptionId: "sub_2" }));

    expect(mockRepositories.teamSubscription.updateIfStatusAndEventNewer).not.toHaveBeenCalled();
    expect(reportedMessages()).toEqual([
      "Paddle subscription event predates the team's canceled subscription",
    ]);
  });

  it("stays quiet about a canceled snapshot for a subscription the team already replaced", async () => {
    mockRepositories.teamSubscription.findByTeamId.mockResolvedValueOnce(existingRow);
    mockGetSubscription.mockResolvedValueOnce(CANCELED_SUMMARY);

    await makeService().apply(input({ paddleSubscriptionId: "sub_2", status: "canceled" }));

    expect(mockRepositories.teamSubscription.updateIfStatusAndEventNewer).not.toHaveBeenCalled();
    expect(mockCancelSubscriptionImmediately).not.toHaveBeenCalled();
    expect(mockListPaidTransactions).not.toHaveBeenCalled();
    expect(mockReportError).not.toHaveBeenCalled();
  });
});

describe("TeamSubscriptionSyncService first sync races", () => {
  it("applies the event as an update when a sibling delivery recorded the subscription first", async () => {
    mockRepositories.teamSubscription.findByTeamId
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(existingRow)
      .mockResolvedValueOnce(existingRow);
    mockRepositories.teamSubscription.create.mockRejectedValueOnce(new Error("unique"));

    await makeService().apply(input({ status: "past_due" }));

    expect(mockRunSequential).toHaveBeenCalledTimes(2);
    expect(
      mockRepositories.teamSubscription.updateIfStatusAndEventNewer,
    ).toHaveBeenCalledExactlyOnceWith(
      "ts_1",
      "active",
      OCCURRED_AT,
      expect.objectContaining({ status: "past_due", lastPaddleEventAt: OCCURRED_AT }),
    );
  });

  it("reports no start for a subscription a sibling delivery recorded first", async () => {
    mockRepositories.teamSubscription.findByTeamId.mockResolvedValueOnce(existingRow);

    await makeService().apply(input());

    expect(capturedEvents()).toEqual([]);
    expect(mockRepositories.teamSubscription.create).not.toHaveBeenCalled();
  });

  it("rethrows a create failure that left the team without a row", async () => {
    mockRepositories.teamSubscription.create.mockRejectedValueOnce(new Error("d1 down"));

    await expect(makeService().apply(input())).rejects.toThrow("d1 down");
    expect(mockRunSequential).toHaveBeenCalledTimes(1);
  });

  it("reads the team again when another delivery took over its canceled row first", async () => {
    const canceledRow = { ...existingRow, paddleSubscriptionId: "sub_old", status: "canceled" };
    mockRepositories.teamSubscription.findByTeamId.mockResolvedValue(canceledRow);
    mockRepositories.teamSubscription.updateIfStatusAndEventNewer
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    await makeService().apply(input());

    expect(mockRunSequential).toHaveBeenCalledTimes(2);
    expect(mockRepositories.teamSubscription.updateIfStatusAndEventNewer).toHaveBeenCalledTimes(2);
  });

  it("fails the delivery, for Paddle to retry, when the team's row keeps changing", async () => {
    mockRepositories.teamSubscription.findByTeamId.mockResolvedValue({
      ...existingRow,
      paddleSubscriptionId: "sub_old",
      status: "canceled",
    });
    mockRepositories.teamSubscription.updateIfStatusAndEventNewer.mockResolvedValue(false);

    await expect(makeService().apply(input())).rejects.toThrow(
      "Team subscription row kept changing under the first sync",
    );
    expect(mockRunSequential).toHaveBeenCalledTimes(5);
  });

  it.each(["active", "trialing", "past_due", "paused"] as const)(
    "applies a cancellation as an update of the %s row a sibling delivery recorded first",
    async (status) => {
      mockRepositories.teamSubscription.findByTeamId.mockResolvedValueOnce({
        ...existingRow,
        status,
      });

      await makeService().applyCancellation(input());

      expect(
        mockRepositories.teamSubscription.updateIfStatusAndEventNewer,
      ).toHaveBeenCalledExactlyOnceWith(
        "ts_1",
        status,
        OCCURRED_AT,
        expect.objectContaining({ status: "canceled", pendingCancel: false }),
      );
    },
  );

  it("writes nothing more for a cancellation whose first sync created the row", async () => {
    await makeService().applyCancellation(input());

    expect(mockRepositories.teamSubscription.create).toHaveBeenCalledWith(
      expect.objectContaining({ status: "canceled" }),
      mockTx,
    );
    expect(mockRepositories.teamSubscription.updateIfStatusAndEventNewer).not.toHaveBeenCalled();
  });
});

const ORPHAN_CLAIM_TTL_MS = 4 * 7 * ONE_DAY_MS;
const ORPHAN_REFUND_REASON = "Duplicate subscription for a team that already had one or none";

function strayOfLiveTeam(): void {
  mockRepositories.teamSubscription.findByTeamId.mockResolvedValue({
    ...existingRow,
    id: "ts_live",
    paddleSubscriptionId: "sub_live",
  });
}

function paidTransaction(
  id: string,
  status: "paid" | "completed" = "completed",
  charged = true,
): PaddleTransactionSummary {
  return { id, status, charged };
}

describe("TeamSubscriptionSyncService ends a stray subscription", () => {
  beforeEach(() => {
    strayOfLiveTeam();
  });

  it("claims the stray's cancel, reports why, and cancels it in Paddle at once", async () => {
    await makeService().apply(input());

    expect(mockGetSubscription).toHaveBeenCalledExactlyOnceWith("sub_1");
    expect(mockClaimOnce).toHaveBeenCalledWith("paddle:orphan-cancel:sub_1", ORPHAN_CLAIM_TTL_MS);
    expect(mockCancelSubscriptionImmediately).toHaveBeenCalledExactlyOnceWith("sub_1");
    expect(mockReportError).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Team already has a live subscription" }),
      {
        extra: {
          phase: "paddle_subscription_sync",
          paddleSubscriptionId: "sub_1",
          customerId: CUSTOMER_ID,
          teamId: TEAM_ID,
          priceId: TEAM_PRICE_ID,
          status: "active",
        },
      },
    );
  });

  it("refunds in full each settled transaction the stray charged, under its own claim", async () => {
    mockListPaidTransactions.mockResolvedValueOnce([
      paidTransaction("txn_1"),
      paidTransaction("txn_2"),
    ]);

    await makeService().apply(input());

    expect(mockListPaidTransactions).toHaveBeenCalledExactlyOnceWith("sub_1");
    expect(mockClaimOnce).toHaveBeenCalledWith("paddle:orphan-refund:txn_1", ORPHAN_CLAIM_TTL_MS);
    expect(mockClaimOnce).toHaveBeenCalledWith("paddle:orphan-refund:txn_2", ORPHAN_CLAIM_TTL_MS);
    expect(mockRefundTransaction).toHaveBeenNthCalledWith(1, "txn_1", ORPHAN_REFUND_REASON);
    expect(mockRefundTransaction).toHaveBeenNthCalledWith(2, "txn_2", ORPHAN_REFUND_REASON);
  });

  it("skips a transaction that charged nothing", async () => {
    mockListPaidTransactions.mockResolvedValueOnce([paidTransaction("txn_0", "completed", false)]);

    await makeService().apply(input());

    expect(mockRefundTransaction).not.toHaveBeenCalled();
    expect(mockClaimOnce).not.toHaveBeenCalledWith(
      "paddle:orphan-refund:txn_0",
      expect.any(Number),
    );
  });

  it("neither reports nor cancels again when a side-by-side delivery holds the cancel, but still refunds", async () => {
    mockClaimOnce.mockImplementation((key) =>
      Promise.resolve(!key.startsWith("paddle:orphan-cancel:")),
    );
    mockListPaidTransactions.mockResolvedValueOnce([paidTransaction("txn_1")]);

    await makeService().apply(input());

    expect(mockCancelSubscriptionImmediately).not.toHaveBeenCalled();
    expect(mockReportError).not.toHaveBeenCalled();
    expect(mockRefundTransaction).toHaveBeenCalledExactlyOnceWith("txn_1", ORPHAN_REFUND_REASON);
  });

  it("fails the delivery with the cancel's own failure when Paddle can neither cancel the stray nor list its payments", async () => {
    mockCancelSubscriptionImmediately.mockRejectedValueOnce(new Error("paddle down"));
    mockListPaidTransactions.mockRejectedValueOnce(new Error("listing down"));

    await expect(makeService().apply(input())).rejects.toThrow("paddle down");
    expect(mockReleaseClaim).toHaveBeenCalledExactlyOnceWith("paddle:orphan-cancel:sub_1");
  });

  it("keeps the cancel claim of a stray it canceled when Paddle cannot list its payments", async () => {
    mockListPaidTransactions.mockRejectedValueOnce(new Error("listing down"));

    await expect(makeService().apply(input())).rejects.toThrow("listing down");
    expect(mockCancelSubscriptionImmediately).toHaveBeenCalledExactlyOnceWith("sub_1");
    expect(mockReleaseClaim).not.toHaveBeenCalled();
    expect(mockRefundTransaction).not.toHaveBeenCalled();
  });

  it("reads the cancel claim while Paddle is still being read for the stray", async () => {
    const live = Promise.withResolvers<PaddleSubscriptionSummary | null>();
    mockGetSubscription.mockReturnValueOnce(live.promise);

    const applied = makeService().apply(input());

    await vi.waitFor(() => {
      expect(mockReadClaim).toHaveBeenCalledExactlyOnceWith("paddle:orphan-cancel:sub_1");
    });
    live.resolve(LIVE_SUMMARY);
    await applied;
    expect(mockCancelSubscriptionImmediately).toHaveBeenCalledExactlyOnceWith("sub_1");
  });

  it("takes no cancel claim once the read finds a side-by-side delivery holds it, but still refunds", async () => {
    mockReadClaim.mockResolvedValueOnce("1");
    mockListPaidTransactions.mockResolvedValueOnce([paidTransaction("txn_1")]);

    await makeService().apply(input());

    expect(mockClaimOnce).not.toHaveBeenCalledWith(
      "paddle:orphan-cancel:sub_1",
      expect.any(Number),
    );
    expect(mockCancelSubscriptionImmediately).not.toHaveBeenCalled();
    expect(mockReportError).not.toHaveBeenCalled();
    expect(mockRefundTransaction).toHaveBeenCalledExactlyOnceWith("txn_1", ORPHAN_REFUND_REASON);
  });

  it("lists the stray's payments while Paddle cancels it, and refunds only once it is canceled", async () => {
    const cancel = Promise.withResolvers<PaddleSubscriptionSummary>();
    mockCancelSubscriptionImmediately.mockReturnValueOnce(cancel.promise);
    mockListPaidTransactions.mockResolvedValueOnce([paidTransaction("txn_1")]);

    const applied = makeService().apply(input());

    await vi.waitFor(() => {
      expect(mockCancelSubscriptionImmediately).toHaveBeenCalledExactlyOnceWith("sub_1");
    });
    expect(mockListPaidTransactions).toHaveBeenCalledExactlyOnceWith("sub_1");
    expect(mockRefundTransaction).not.toHaveBeenCalled();

    cancel.resolve(CANCELED_SUMMARY);
    await applied;
    expect(mockRefundTransaction).toHaveBeenCalledExactlyOnceWith("txn_1", ORPHAN_REFUND_REASON);
  });

  it("fails the delivery when Paddle cannot be read for the stray", async () => {
    mockGetSubscription.mockRejectedValueOnce(new Error("paddle down"));

    await expect(makeService().apply(input())).rejects.toThrow("paddle down");
    expect(mockCancelSubscriptionImmediately).not.toHaveBeenCalled();
  });

  it("leaves alone an old subscription that ended on its own, with no cancel claim held", async () => {
    mockGetSubscription.mockResolvedValueOnce(CANCELED_SUMMARY);

    await makeService().apply(input());

    expect(mockReadClaim).toHaveBeenCalledExactlyOnceWith("paddle:orphan-cancel:sub_1");
    expect(mockCancelSubscriptionImmediately).not.toHaveBeenCalled();
    expect(mockListPaidTransactions).not.toHaveBeenCalled();
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("leaves alone a stray Paddle no longer holds, with no cancel claim held", async () => {
    mockGetSubscription.mockResolvedValueOnce(null);

    await makeService().apply(input());

    expect(mockCancelSubscriptionImmediately).not.toHaveBeenCalled();
    expect(mockListPaidTransactions).not.toHaveBeenCalled();
  });

  it.each([
    { state: "canceled", summary: CANCELED_SUMMARY },
    { state: "gone", summary: null },
  ])(
    "still refunds a stray this sync canceled once Paddle shows it $state",
    async ({ summary }) => {
      mockGetSubscription.mockResolvedValueOnce(summary);
      mockReadClaim.mockResolvedValueOnce("1");
      mockListPaidTransactions.mockResolvedValueOnce([paidTransaction("txn_1")]);

      await makeService().apply(input());

      expect(mockCancelSubscriptionImmediately).not.toHaveBeenCalled();
      expect(mockRefundTransaction).toHaveBeenCalledExactlyOnceWith("txn_1", ORPHAN_REFUND_REASON);
    },
  );
});

describe("TeamSubscriptionSyncService stray refunds that do not go through", () => {
  const FRESH = new Date(OCCURRED_AT.getTime() + 60_000);
  const TWO_DAYS_LATER = new Date(OCCURRED_AT.getTime() + 2 * ONE_DAY_MS);

  beforeEach(() => {
    strayOfLiveTeam();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("refunds what settled and fails the delivery while a charge is still settling", async () => {
    vi.useFakeTimers({ now: FRESH });
    mockListPaidTransactions.mockResolvedValueOnce([
      paidTransaction("txn_1"),
      paidTransaction("txn_2", "paid"),
    ]);

    await expect(makeService().apply(input())).rejects.toThrow(
      "Stray Paddle subscription has a payment that is not settled yet",
    );
    expect(mockRefundTransaction).toHaveBeenCalledExactlyOnceWith("txn_1", ORPHAN_REFUND_REASON);
    expect(reportedMessages()).not.toContain("Stray Paddle subscription needs a manual refund");
  });

  it("ignores an unsettled transaction that charged nothing", async () => {
    vi.useFakeTimers({ now: FRESH });
    mockListPaidTransactions.mockResolvedValueOnce([paidTransaction("txn_0", "paid", false)]);

    await expect(makeService().apply(input())).resolves.toBeUndefined();
  });

  it("flags a payment still settling two days on for a manual refund", async () => {
    vi.useFakeTimers({ now: TWO_DAYS_LATER });
    mockListPaidTransactions.mockResolvedValueOnce([paidTransaction("txn_2", "paid")]);

    await expect(makeService().apply(input())).rejects.toThrow(
      "Stray Paddle subscription has a payment that is not settled yet",
    );
    expect(mockReportError).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Stray Paddle subscription needs a manual refund" }),
      {
        extra: {
          phase: "paddle_subscription_sync",
          paddleSubscriptionId: "sub_1",
          paddleTransactionId: null,
          customerId: CUSTOMER_ID,
          teamId: TEAM_ID,
        },
      },
    );
  });

  it("flags nothing a moment before the two days are up", async () => {
    vi.useFakeTimers({ now: new Date(TWO_DAYS_LATER.getTime() - 1) });
    mockListPaidTransactions.mockResolvedValueOnce([paidTransaction("txn_2", "paid")]);

    await expect(makeService().apply(input())).rejects.toThrow();
    expect(reportedMessages()).not.toContain("Stray Paddle subscription needs a manual refund");
  });

  it("refunds every settled charge side by side rather than one after another", async () => {
    const firstRefund = Promise.withResolvers<undefined>();
    mockListPaidTransactions.mockResolvedValueOnce([
      paidTransaction("txn_1"),
      paidTransaction("txn_2"),
    ]);
    mockRefundTransaction.mockReturnValueOnce(firstRefund.promise);

    const applied = makeService().apply(input());

    await vi.waitFor(() => {
      expect(mockRefundTransaction).toHaveBeenCalledWith("txn_2", ORPHAN_REFUND_REASON);
    });
    firstRefund.resolve(undefined);
    await applied;
    expect(mockRefundTransaction).toHaveBeenCalledWith("txn_1", ORPHAN_REFUND_REASON);
  });

  it("waits for every refund, releasing each refused one's claim, before failing the delivery", async () => {
    vi.useFakeTimers({ now: FRESH });
    const secondRefund = Promise.withResolvers<undefined>();
    mockListPaidTransactions.mockResolvedValueOnce([
      paidTransaction("txn_1"),
      paidTransaction("txn_2"),
    ]);
    mockRefundTransaction
      .mockRejectedValueOnce(new Error("txn_1 refused"))
      .mockReturnValueOnce(secondRefund.promise);
    let settled = false;

    const applied = makeService()
      .apply(input())
      .finally(() => {
        settled = true;
      });

    await vi.waitFor(() => {
      expect(mockReleaseClaim).toHaveBeenCalledWith("paddle:orphan-refund:txn_1");
    });
    expect(settled).toBe(false);

    secondRefund.reject(new Error("txn_2 refused"));
    await expect(applied).rejects.toThrow("txn_1 refused");
    expect(mockReleaseClaim).toHaveBeenCalledTimes(2);
    expect(mockReleaseClaim).toHaveBeenCalledWith("paddle:orphan-refund:txn_2");
  });

  it("flags a refund still refused two days on for a manual refund of that transaction", async () => {
    vi.useFakeTimers({ now: TWO_DAYS_LATER });
    mockListPaidTransactions.mockResolvedValueOnce([paidTransaction("txn_1")]);
    mockRefundTransaction.mockRejectedValueOnce(new Error("refund refused"));

    await expect(makeService().apply(input())).rejects.toThrow("refund refused");
    expect(mockReportError).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Stray Paddle subscription needs a manual refund" }),
      expect.objectContaining({
        extra: expect.objectContaining({ paddleTransactionId: "txn_1" }),
      }),
    );
  });
});

describe("TeamSubscriptionSyncService.apply on a known subscription", () => {
  it("syncs status, plan and the billing period from the snapshot, and never the seats", async () => {
    mockRepositories.teamSubscription.findByPaddleSubscriptionId.mockResolvedValueOnce(existingRow);
    const nextEnd = new Date("2026-09-01T00:00:00.000Z");

    await makeService().apply(
      input({
        priceId: BUSINESS_PRICE_ID,
        status: "past_due",
        currentPeriodStart: PERIOD_END,
        currentPeriodEnd: nextEnd,
      }),
    );

    expect(mockRepositories.teamSubscription.updateIfStatusAndEventNewer).toHaveBeenCalledWith(
      "ts_1",
      "active",
      OCCURRED_AT,
      {
        status: "past_due",
        lastPaddleEventAt: OCCURRED_AT,
        plan: "business",
        billingInterval: "month",
        currentPeriodStart: PERIOD_END,
        currentPeriodEnd: nextEnd,
      },
    );
  });

  it("mirrors a Paddle scheduled cancel and supersedes the app-side pending change", async () => {
    const effectiveAt = new Date("2026-08-01T00:00:00.000Z");
    mockRepositories.teamSubscription.findByPaddleSubscriptionId.mockResolvedValueOnce({
      ...existingRow,
      pendingPlan: "solo",
      pendingEffectiveAt: new Date("2026-08-01T00:00:00.000Z"),
    });

    await makeService().apply(input({ cancelEffectiveAt: effectiveAt }));

    expect(mockRepositories.teamSubscription.updateIfStatusAndEventNewer).toHaveBeenCalledWith(
      "ts_1",
      "active",
      OCCURRED_AT,
      expect.objectContaining({
        pendingPlan: null,
        pendingBillingInterval: null,
        pendingCancel: true,
        pendingEffectiveAt: effectiveAt,
      }),
    );
  });

  it("keeps the row's plan when the price no longer maps to a configured plan", async () => {
    mockRepositories.teamSubscription.findByPaddleSubscriptionId.mockResolvedValueOnce(existingRow);

    await makeService().apply(input({ priceId: "pri_unknown" }));

    const data = mockRepositories.teamSubscription.updateIfStatusAndEventNewer.mock.calls[0]?.[3];
    expect(data).not.toHaveProperty("plan");
    expect(data).not.toHaveProperty("billingInterval");
    expect(mockReportError).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Paddle subscription price maps to no configured plan" }),
      expect.anything(),
    );
  });

  it("throws when the price catalog is unreadable, rather than writing a partial snapshot", async () => {
    mockRepositories.teamSubscription.findByPaddleSubscriptionId.mockResolvedValueOnce(existingRow);
    mockGetPlanSelectionForPriceId.mockRejectedValue(new Error("paddle down"));

    await expect(makeService().apply(input())).rejects.toThrow("paddle down");
    expect(mockRepositories.teamSubscription.updateIfStatusAndEventNewer).not.toHaveBeenCalled();
  });

  it("keeps the persisted period when the snapshot omits it", async () => {
    mockRepositories.teamSubscription.findByPaddleSubscriptionId.mockResolvedValueOnce(existingRow);

    await makeService().apply(input({ currentPeriodStart: null, currentPeriodEnd: null }));

    expect(mockRepositories.teamSubscription.updateIfStatusAndEventNewer).toHaveBeenCalledWith(
      "ts_1",
      "active",
      OCCURRED_AT,
      { status: "active", plan: "team", billingInterval: "month", lastPaddleEventAt: OCCURRED_AT },
    );
  });

  it("applies an event to a row no Paddle event has touched yet", async () => {
    mockRepositories.teamSubscription.findByPaddleSubscriptionId.mockResolvedValueOnce({
      ...existingRow,
      lastPaddleEventAt: null,
    });

    await makeService().apply(input());

    expect(mockRepositories.teamSubscription.updateIfStatusAndEventNewer).toHaveBeenCalledWith(
      "ts_1",
      "active",
      OCCURRED_AT,
      expect.objectContaining({ lastPaddleEventAt: OCCURRED_AT }),
    );
  });
});

describe("TeamSubscriptionSyncService.applyCancellation", () => {
  it("ignores a stale cancellation when a newer event was already applied", async () => {
    const newer = new Date("2026-07-20T00:00:00.000Z");
    mockRepositories.teamSubscription.findByPaddleSubscriptionId.mockResolvedValueOnce({
      ...existingRow,
      lastPaddleEventAt: newer,
    });

    await makeService().applyCancellation(input());

    expect(mockRepositories.teamSubscription.updateIfStatusAndEventNewer).not.toHaveBeenCalled();
  });
});

describe("TeamSubscriptionSyncService PostHog subscription_started", () => {
  it("reports only after the subscription is written, never inside the write sequence", async () => {
    mockRunSequential.mockImplementationOnce(async (callback) => {
      const outcome = await callback(mockTx);
      expect(mockCapturePosthogEvent).not.toHaveBeenCalled();
      return outcome;
    });

    await makeService().apply(input());

    const [upsertOrder] = mockRepositories.teamSubscription.create.mock.invocationCallOrder;
    const [captureOrder] = mockCapturePosthogEvent.mock.invocationCallOrder;
    expect(captureOrder).toBeGreaterThan(upsertOrder ?? Number.POSITIVE_INFINITY);
  });

  it("reports nothing when the team already has a live subscription", async () => {
    mockRepositories.teamSubscription.findByTeamId.mockResolvedValueOnce(existingRow);

    await makeService().apply(input({ paddleSubscriptionId: "sub_2" }));

    expect(mockCapturePosthogEvent).not.toHaveBeenCalled();
  });

  it("reports nothing for a new subscription that is not active yet", async () => {
    await makeService().apply(input({ status: "trialing" }));

    expect(mockRepositories.teamSubscription.create).toHaveBeenCalledOnce();
    expect(mockCapturePosthogEvent).not.toHaveBeenCalled();
  });

  it("reports subscription_started when a canceled team re-subscribes", async () => {
    mockRepositories.teamSubscription.findByTeamId.mockResolvedValueOnce({
      ...existingRow,
      status: "canceled",
    });

    await makeService().apply(input({ status: "active", paddleSubscriptionId: "sub_2" }));

    expect(capturedEvents()).toEqual(["subscription_started"]);
  });

  it("reports a stored trialing subscription's first active event, for the team its row belongs to", async () => {
    stubStoredSubscription({ status: "trialing", teamId: OTHER_TEAM_ID });

    await makeService().apply(input({ status: "active" }));
    const capture = await resolveCapture();

    expect(capturedEvents()).toEqual(["subscription_started"]);
    expect(capture?.properties).toMatchObject({ team_id: OTHER_TEAM_ID });
    expect(mockRepositories.teamMember.findOwnerByPaddleCustomerId).toHaveBeenCalledWith(
      OTHER_TEAM_ID,
      CUSTOMER_ID,
    );
  });

  it("reports nothing when the active snapshot's price maps to no plan", async () => {
    stubStoredSubscription({ status: "trialing" });

    await makeService().apply(input({ status: "active", priceId: "pri_unknown" }));

    expect(mockRepositories.teamSubscription.updateIfStatusAndEventNewer).toHaveBeenCalled();
    expect(mockCapturePosthogEvent).not.toHaveBeenCalled();
  });

  it("reports nothing for a redelivery of the event already applied", async () => {
    stubStoredSubscription({ status: "trialing", lastPaddleEventAt: OCCURRED_AT });

    await makeService().apply(input({ status: "active" }));

    expect(mockCapturePosthogEvent).not.toHaveBeenCalled();
  });

  it("reports nothing when a newer event moved the watermark before the write", async () => {
    stubStoredSubscription({ status: "trialing" });
    mockRepositories.teamSubscription.updateIfStatusAndEventNewer.mockResolvedValueOnce(false);

    await makeService().apply(input({ status: "active" }));

    expect(mockCapturePosthogEvent).not.toHaveBeenCalled();
  });

  it("fails the delivery, for Paddle to retry, when the row keeps changing under the write", async () => {
    stubStoredSubscription({ status: "trialing" });
    mockRepositories.teamSubscription.findByPaddleSubscriptionId.mockResolvedValue({
      ...existingRow,
      status: "trialing",
    });
    mockRepositories.teamSubscription.updateIfStatusAndEventNewer.mockResolvedValue(false);

    await expect(makeService().apply(input({ status: "active" }))).rejects.toThrow(
      "Paddle subscription row kept changing under the sync",
    );
    expect(mockRepositories.teamSubscription.updateIfStatusAndEventNewer).toHaveBeenCalledTimes(5);
    expect(mockCapturePosthogEvent).not.toHaveBeenCalled();
  });
});

describe("TeamSubscriptionSyncService PostHog on updates that are not transitions", () => {
  it.each(["trialing", "active", "past_due", "paused"] as const)(
    "reports nothing when the status stays %s",
    async (status) => {
      stubStoredSubscription({ status });

      await makeService().apply(input({ status }));

      expect(mockCapturePosthogEvent).not.toHaveBeenCalled();
    },
  );
});

describe("TeamSubscriptionSyncService PostHog subscription_canceled", () => {
  it("reports subscription_canceled when an update moves the status to canceled", async () => {
    stubStoredSubscription({ status: "active" });

    await makeService().apply(input({ status: "canceled" }));

    expect(capturedEvents()).toEqual(["subscription_canceled"]);
  });

  it("reports nothing when an already-canceled subscription gets another cancellation", async () => {
    stubStoredSubscription({ status: "canceled" });

    await makeService().applyCancellation(input());

    expect(mockRepositories.teamSubscription.updateIfStatusAndEventNewer).toHaveBeenCalled();
    expect(mockCapturePosthogEvent).not.toHaveBeenCalled();
  });

  it("reports nothing when a newer event moved the watermark before the cancellation was written", async () => {
    stubStoredSubscription({ status: "active" });
    mockRepositories.teamSubscription.updateIfStatusAndEventNewer.mockResolvedValueOnce(false);

    await makeService().applyCancellation(input());

    expect(mockCapturePosthogEvent).not.toHaveBeenCalled();
  });

  it("names the status the cancellation replaced when another delivery changed it first", async () => {
    stubStoredSubscription({ status: "active" });
    mockRepositories.teamSubscription.updateIfStatusAndEventNewer.mockResolvedValueOnce(false);
    stubStoredSubscription({
      status: "past_due",
      lastPaddleEventAt: new Date("2026-07-04T00:00:00.000Z"),
    });

    await makeService().applyCancellation(input());

    expect((await resolveCapture())?.properties).toMatchObject({ previous_status: "past_due" });
  });
});

describe("TeamSubscriptionSyncService PostHog transition resolver", () => {
  it("claims the transition once per event and Paddle subscription, for a day", async () => {
    await makeService().apply(input());
    await resolveCapture();

    expect(mockClaimOnce).toHaveBeenCalledExactlyOnceWith(
      "posthog:subscription_started:sub_1",
      ONE_DAY_MS,
    );
  });

  it("sends nothing when a parallel delivery of the same change already claimed it", async () => {
    stubStoredSubscription({ status: "trialing" });
    mockClaimOnce.mockResolvedValueOnce(false);

    await makeService().apply(input({ status: "active" }));

    expect(await resolveCapture()).toBeNull();
    expect(mockRepositories.teamMember.findOwnerByPaddleCustomerId).not.toHaveBeenCalled();
  });

  it("claims and looks up the owner only when the event is sent, not while the webhook is answered", async () => {
    stubStoredSubscription({ status: "trialing" });

    await makeService().apply(input({ status: "active" }));

    expect(mockClaimOnce).not.toHaveBeenCalled();
    expect(mockRepositories.teamMember.findOwnerByPaddleCustomerId).not.toHaveBeenCalled();

    await resolveCapture();

    expect(mockRepositories.teamMember.findOwnerByPaddleCustomerId).toHaveBeenCalledWith(
      TEAM_ID,
      CUSTOMER_ID,
    );
  });

  it("sends nothing when the team has no owner for the paying customer", async () => {
    stubStoredSubscription({ status: "active" });
    mockRepositories.teamMember.findOwnerByPaddleCustomerId.mockResolvedValueOnce(null);

    await makeService().applyCancellation(input());

    expect(await resolveCapture()).toBeNull();
  });

  it("reports a missing owner to error tracking the way the sync reports it", async () => {
    stubStoredSubscription({ status: "active" });
    mockRepositories.teamMember.findOwnerByPaddleCustomerId.mockResolvedValueOnce(null);

    await makeService().applyCancellation(input());
    await resolveCapture();

    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        message: "Paddle subscription customer does not own the team it names",
      }),
      expect.objectContaining({
        extra: expect.objectContaining({ phase: "paddle_subscription_sync" }),
      }),
    );
  });

  it("names the stored subscription's team, the one it looked the owner up on, in that report", async () => {
    stubStoredSubscription({ status: "active", teamId: OTHER_TEAM_ID });
    mockRepositories.teamMember.findOwnerByPaddleCustomerId.mockResolvedValueOnce(null);

    await makeService().applyCancellation(input({ teamId: TEAM_ID }));
    await resolveCapture();

    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        message: "Paddle subscription customer does not own the team it names",
      }),
      { extra: expect.objectContaining({ teamId: OTHER_TEAM_ID }) },
    );
  });
});
