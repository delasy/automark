import type { Prisma, TeamAccessProjection, TeamSubscription } from "@huglead/db";
import { errors, httpStatus } from "@huglead/shared/constants";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockDeep } from "vitest-mock-extended";

const { mockRepositories } = vi.hoisted(() => ({
  mockRepositories: {
    teamSubscription: {
      findByTeamId: vi.fn<(teamId: string, tx?: unknown) => Promise<unknown>>(),
    },
  },
}));

vi.mock("@huglead/db", () => ({
  repositories: mockRepositories,
}));

const { TeamAccessRestrictedError, TeamPlanService, teamNeedsOnboarding } =
  await import("../../../src/services/team-plan.service.js");

const accessRow: TeamAccessProjection = { id: "t_1", subscription: null };

const paidAccessRow: TeamAccessProjection = {
  ...accessRow,
  subscription: { plan: "team", status: "active" },
};

const baseSubscription: TeamSubscription = {
  id: "ts_1",
  teamId: "t_1",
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

type PlanService = InstanceType<typeof TeamPlanService>;

function makeService(): PlanService {
  return new TeamPlanService();
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRepositories.teamSubscription.findByTeamId.mockResolvedValue(null);
});

function thrownBy(run: () => void): unknown {
  try {
    run();
  } catch (err) {
    return err;
  }

  return null;
}

describe("teamNeedsOnboarding", () => {
  it("is true only while the team has no subscription row", () => {
    expect(teamNeedsOnboarding({ subscription: null })).toBe(true);
    expect(teamNeedsOnboarding({ subscription: { plan: "team", status: "canceled" } })).toBe(false);
  });
});

describe("TeamPlanService.assertAccessible", () => {
  it("passes an access row for a team on an active plan, reading nothing", () => {
    const service: PlanService = makeService();

    expect(() => {
      service.assertAccessible(paidAccessRow);
    }).not.toThrow();
    expect(mockRepositories.teamSubscription.findByTeamId).not.toHaveBeenCalled();
  });

  it("refuses an access row for a team without a plan with 402", () => {
    const service: PlanService = makeService();
    const err = thrownBy(() => {
      service.assertAccessible(accessRow);
    });

    expect(err).toBeInstanceOf(TeamAccessRestrictedError);
    expect(err).toMatchObject({
      status: httpStatus.PAYMENT_REQUIRED,
      message: errors.TEAM_ACCESS_RESTRICTED,
      teamId: "t_1",
    });
  });

  it("refuses a missing access row as a deleted team with 404", () => {
    const service: PlanService = makeService();

    expect(
      thrownBy(() => {
        service.assertAccessible(null);
      }),
    ).toMatchObject({ status: httpStatus.NOT_FOUND });
  });
});

describe("TeamPlanService.resolveAccessState", () => {
  it.each(["trialing", "active", "past_due"] as const)("reads a %s team as normal", (status) => {
    expect(makeService().resolveAccessState({ subscription: { plan: "team", status } })).toBe(
      "normal",
    );
  });

  it.each(["paused", "canceled"] as const)("reads a %s team as restricted", (status) => {
    expect(makeService().resolveAccessState({ subscription: { plan: "team", status } })).toBe(
      "restricted",
    );
  });

  it("reads a team with no subscription as restricted", () => {
    expect(makeService().resolveAccessState(accessRow)).toBe("restricted");
  });
});

describe("TeamPlanService.assertTeamAccessible", () => {
  const tx = mockDeep<Prisma.TransactionClient>();

  it.each(["trialing", "active", "past_due"] as const)(
    "passes a team whose subscription is %s, read on the caller's client",
    async (status) => {
      mockRepositories.teamSubscription.findByTeamId.mockResolvedValueOnce({
        ...baseSubscription,
        status,
      });

      await expect(makeService().assertTeamAccessible("t_1", tx)).resolves.toBeUndefined();
      expect(mockRepositories.teamSubscription.findByTeamId).toHaveBeenCalledExactlyOnceWith(
        "t_1",
        tx,
      );
    },
  );

  it.each([
    ["no subscription", null],
    ["a paused subscription", { ...baseSubscription, status: "paused" }],
    ["a canceled subscription", { ...baseSubscription, status: "canceled" }],
  ])("refuses a team with %s with 402", async (_label, subscription) => {
    mockRepositories.teamSubscription.findByTeamId.mockResolvedValueOnce(subscription);

    await expect(makeService().assertTeamAccessible("t_1", tx)).rejects.toMatchObject({
      status: httpStatus.PAYMENT_REQUIRED,
      message: errors.TEAM_ACCESS_RESTRICTED,
      teamId: "t_1",
    });
  });
});

describe("TeamPlanService.getPlanView", () => {
  it("describes a team with no subscription row as restricted", async () => {
    expect(await makeService().getPlanView("t_1")).toEqual({
      accessState: "restricted",
      status: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      cancelsAt: null,
    });
  });

  it("carries the period and the date a scheduled cancellation takes effect", async () => {
    const effectiveAt = new Date("2026-08-01T00:00:00.000Z");
    mockRepositories.teamSubscription.findByTeamId.mockResolvedValueOnce({
      ...baseSubscription,
      pendingCancel: true,
      pendingEffectiveAt: effectiveAt,
    });

    expect(await makeService().getPlanView("t_1")).toEqual({
      accessState: "normal",
      status: "active",
      currentPeriodStart: baseSubscription.currentPeriodStart,
      currentPeriodEnd: baseSubscription.currentPeriodEnd,
      cancelsAt: effectiveAt,
    });
  });

  it("reads a date left behind without a cancellation as nothing scheduled", async () => {
    mockRepositories.teamSubscription.findByTeamId.mockResolvedValueOnce({
      ...baseSubscription,
      pendingEffectiveAt: new Date("2026-08-01T00:00:00.000Z"),
    });

    expect(await makeService().getPlanView("t_1")).toMatchObject({ cancelsAt: null });
  });
});
