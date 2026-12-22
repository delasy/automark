import type { Team, TeamAccessProjection, TeamSubscription } from "@automark/db";
import { errors, httpStatus, planLimits } from "@automark/shared/constants";
import fc from "fast-check";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockRepositories } = vi.hoisted(() => ({
  mockRepositories: {
    team: {
      findCapAccessById: vi.fn<(teamId: string, tx?: unknown) => Promise<unknown>>(),
      findById: vi.fn<(teamId: string, tx?: unknown) => Promise<unknown>>(),
      setOnboardingPlan:
        vi.fn<(teamId: string, plan: unknown, interval: unknown) => Promise<unknown>>(),
    },
    teamMember: {
      countForTeam: vi.fn<(teamId: string, tx?: unknown) => Promise<number>>(),
      findTrialEligibleTeamIds: vi.fn<(teamIds: string[], tx?: unknown) => Promise<Set<string>>>(),
    },
    teamSubscription: {
      findByTeamId: vi.fn<(teamId: string, tx?: unknown) => Promise<unknown>>(),
    },
  },
}));

vi.mock("@automark/db", () => ({
  repositories: mockRepositories,
}));

const { TeamAccessRestrictedError, TeamPlanService, resolveHeldCap, teamNeedsOnboarding } =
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

const baseTeam: Team = {
  id: "t_1",
  name: "Automark",
  slug: "automark",
  onboardingPlan: null,
  onboardingBillingInterval: null,
  createdAt: new Date("2026-06-01T00:00:00.000Z"),
  updatedAt: new Date("2026-06-01T00:00:00.000Z"),
  deletedAt: null,
};

type PlanService = InstanceType<typeof TeamPlanService>;

function makeService(): PlanService {
  return new TeamPlanService();
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRepositories.team.findCapAccessById.mockResolvedValue({
    id: baseTeam.id,
    subscription: { plan: "team", status: "active", pendingPlan: null, pendingEffectiveAt: null },
  });
  mockRepositories.team.findById.mockResolvedValue(baseTeam);
  mockRepositories.teamMember.countForTeam.mockResolvedValue(1);
  mockRepositories.teamMember.findTrialEligibleTeamIds.mockResolvedValue(new Set());
  mockRepositories.teamSubscription.findByTeamId.mockResolvedValue(null);
});

const DOWNGRADE_AT = new Date("2026-08-01T00:00:00.000Z");

function capSubscription(overrides: Partial<TeamSubscription> = {}) {
  const subscription = { ...baseSubscription, ...overrides };

  return {
    plan: subscription.plan,
    status: subscription.status,
    pendingPlan: subscription.pendingPlan,
    pendingEffectiveAt: subscription.pendingEffectiveAt,
  };
}

function capAccess(subscription: ReturnType<typeof capSubscription> | null) {
  return { id: baseTeam.id, subscription };
}

function thrownBy(run: () => void): unknown {
  try {
    run();
  } catch (err) {
    return err;
  }

  return null;
}

describe("TeamPlanService.getCapPlan resolution", () => {
  it("returns the subscribed plan with no downgrade, passing the transaction client through", async () => {
    const tx = {} as never;

    expect(await makeService().getCapPlan("t_1", tx)).toEqual({
      plan: "team",
      scheduledDowngrade: null,
    });
    expect(mockRepositories.team.findCapAccessById).toHaveBeenCalledExactlyOnceWith("t_1", tx);
    expect(mockRepositories.teamSubscription.findByTeamId).not.toHaveBeenCalled();
  });

  it("returns a higher subscribed plan", async () => {
    mockRepositories.team.findCapAccessById.mockResolvedValueOnce(
      capAccess(capSubscription({ plan: "business" })),
    );

    expect((await makeService().getCapPlan("t_1")).plan).toBe("business");
  });

  it("keeps the paid plan while Paddle is dunning a past_due subscription", async () => {
    mockRepositories.team.findCapAccessById.mockResolvedValueOnce(
      capAccess(capSubscription({ status: "past_due" })),
    );

    expect((await makeService().getCapPlan("t_1")).plan).toBe("team");
  });

  it("answers 404 when the team is gone", async () => {
    mockRepositories.team.findCapAccessById.mockResolvedValueOnce(null);

    await expect(makeService().getCapPlan("t_missing")).rejects.toMatchObject({
      status: httpStatus.NOT_FOUND,
    });
  });

  it.each([
    ["no subscription", null],
    ["a paused subscription", capSubscription({ status: "paused" })],
    ["a canceled subscription", capSubscription({ status: "canceled" })],
  ])("answers 402 TEAM_ACCESS_RESTRICTED for a team with %s", async (_label, subscription) => {
    mockRepositories.team.findCapAccessById.mockResolvedValueOnce(capAccess(subscription));

    await expect(makeService().getCapPlan("t_1")).rejects.toMatchObject({
      status: httpStatus.PAYMENT_REQUIRED,
      message: errors.TEAM_ACCESS_RESTRICTED,
    });
  });
});

describe("TeamPlanService.getCapPlan scheduled downgrade", () => {
  it("carries a downgrade to a lower plan with its effective date", async () => {
    mockRepositories.team.findCapAccessById.mockResolvedValueOnce(
      capAccess(
        capSubscription({
          plan: "business",
          pendingPlan: "team",
          pendingEffectiveAt: DOWNGRADE_AT,
        }),
      ),
    );

    expect(await makeService().getCapPlan("t_1")).toEqual({
      plan: "business",
      scheduledDowngrade: { plan: "team", effectiveAt: DOWNGRADE_AT },
    });
  });

  it("holds the caps during a trial too", async () => {
    mockRepositories.team.findCapAccessById.mockResolvedValueOnce(
      capAccess(
        capSubscription({
          status: "trialing",
          pendingPlan: "solo",
          pendingEffectiveAt: DOWNGRADE_AT,
        }),
      ),
    );

    expect((await makeService().getCapPlan("t_1")).scheduledDowngrade).toEqual({
      plan: "solo",
      effectiveAt: DOWNGRADE_AT,
    });
  });

  it("ignores a pending upgrade, which never holds the caps lower", async () => {
    mockRepositories.team.findCapAccessById.mockResolvedValueOnce(
      capAccess(capSubscription({ pendingPlan: "business", pendingEffectiveAt: DOWNGRADE_AT })),
    );

    expect((await makeService().getCapPlan("t_1")).scheduledDowngrade).toBeNull();
  });

  it("ignores a pending change back to the same plan", async () => {
    mockRepositories.team.findCapAccessById.mockResolvedValueOnce(
      capAccess(capSubscription({ pendingPlan: "team", pendingEffectiveAt: DOWNGRADE_AT })),
    );

    expect((await makeService().getCapPlan("t_1")).scheduledDowngrade).toBeNull();
  });

  it("ignores a cycle-only switch, which names no plan", async () => {
    mockRepositories.team.findCapAccessById.mockResolvedValueOnce(
      capAccess(capSubscription({ pendingPlan: null, pendingEffectiveAt: DOWNGRADE_AT })),
    );

    expect((await makeService().getCapPlan("t_1")).scheduledDowngrade).toBeNull();
  });

  it("ignores a pending plan with no effective date", async () => {
    mockRepositories.team.findCapAccessById.mockResolvedValueOnce(
      capAccess(
        capSubscription({ plan: "business", pendingPlan: "solo", pendingEffectiveAt: null }),
      ),
    );

    expect((await makeService().getCapPlan("t_1")).scheduledDowngrade).toBeNull();
  });
});

describe("resolveHeldCap", () => {
  const plans = ["solo", "team", "business", "enterprise"] as const;

  it("holds the smaller of the two plans' caps and names the downgrade only when it lowers the cap", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...plans),
        fc.option(fc.constantFrom(...plans), { nil: null }),
        (plan, scheduledPlan) => {
          const downgrade =
            scheduledPlan === null ? null : { plan: scheduledPlan, effectiveAt: DOWNGRADE_AT };
          const ownCap = planLimits[plan].members;
          const caps = [ownCap, scheduledPlan === null ? null : planLimits[scheduledPlan].members];
          const finite = caps.filter((cap): cap is number => cap !== null);
          const expectedCap = finite.length === 0 ? null : Math.min(...finite);

          expect(resolveHeldCap({ plan, scheduledDowngrade: downgrade }, "members")).toEqual({
            cap: expectedCap,
            heldBy: expectedCap === ownCap ? null : downgrade,
          });
        },
      ),
    );
  });
});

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
    expect(mockRepositories.team.findCapAccessById).not.toHaveBeenCalled();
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

describe("TeamPlanService.getEntitlements", () => {
  it("describes a team with no subscription row as restricted", async () => {
    expect(await makeService().getEntitlements("t_1")).toEqual({
      plan: null,
      onboardingPlan: null,
      onboardingBillingInterval: null,
      accessState: "restricted",
      status: null,
      billingInterval: null,
      trialEligible: false,
      memberCount: 1,
      limits: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      pendingChange: null,
    });
  });

  it("describes a subscribed team with a pending downgrade", async () => {
    const effectiveAt = new Date("2026-08-01T00:00:00.000Z");
    mockRepositories.teamSubscription.findByTeamId.mockResolvedValueOnce({
      ...baseSubscription,
      pendingPlan: "solo",
      pendingCancel: false,
      pendingEffectiveAt: effectiveAt,
    });
    mockRepositories.teamMember.countForTeam.mockResolvedValueOnce(3);

    expect(await makeService().getEntitlements("t_1")).toEqual({
      plan: "team",
      onboardingPlan: null,
      onboardingBillingInterval: null,
      accessState: "normal",
      status: "active",
      billingInterval: "month",
      trialEligible: false,
      memberCount: 3,
      limits: planLimits.team,
      currentPeriodStart: baseSubscription.currentPeriodStart,
      currentPeriodEnd: baseSubscription.currentPeriodEnd,
      pendingChange: {
        plan: "solo",
        interval: null,
        cancel: false,
        effectiveAt,
      },
    });
  });

  it("reports the annual cycle a subscription bills on", async () => {
    mockRepositories.teamSubscription.findByTeamId.mockResolvedValueOnce({
      ...baseSubscription,
      billingInterval: "year",
    });

    expect(await makeService().getEntitlements("t_1")).toMatchObject({ billingInterval: "year" });
  });

  it("reports a scheduled switch to monthly billing as a pending change that keeps the plan", async () => {
    const effectiveAt = new Date("2027-07-01T00:00:00.000Z");
    mockRepositories.teamSubscription.findByTeamId.mockResolvedValueOnce({
      ...baseSubscription,
      billingInterval: "year",
      pendingBillingInterval: "month",
      pendingEffectiveAt: effectiveAt,
    });

    expect((await makeService().getEntitlements("t_1")).pendingChange).toEqual({
      plan: null,
      interval: "month",
      cancel: false,
      effectiveAt,
    });
  });

  it("reports the team as trial-eligible while its owner has never trialed", async () => {
    mockRepositories.teamMember.findTrialEligibleTeamIds.mockResolvedValueOnce(new Set(["t_1"]));

    expect(await makeService().getEntitlements("t_1")).toMatchObject({ trialEligible: true });
  });

  it("reports the onboarding cycle picked with the plan while the team has no subscription", async () => {
    mockRepositories.team.findById.mockResolvedValueOnce({
      ...baseTeam,
      onboardingPlan: "business",
      onboardingBillingInterval: "year",
    });

    expect(await makeService().getEntitlements("t_1")).toMatchObject({
      onboardingPlan: "business",
      onboardingBillingInterval: "year",
    });
  });

  it("stops reporting the onboarding cycle once a subscription exists", async () => {
    mockRepositories.team.findById.mockResolvedValueOnce({
      ...baseTeam,
      onboardingPlan: "business",
      onboardingBillingInterval: "year",
    });
    mockRepositories.teamSubscription.findByTeamId.mockResolvedValueOnce(baseSubscription);

    expect(await makeService().getEntitlements("t_1")).toMatchObject({
      onboardingPlan: null,
      onboardingBillingInterval: null,
    });
  });

  it("keeps the cycle of a canceled subscription", async () => {
    mockRepositories.teamSubscription.findByTeamId.mockResolvedValueOnce({
      ...baseSubscription,
      status: "canceled",
      billingInterval: "year",
    });

    expect(await makeService().getEntitlements("t_1")).toMatchObject({
      accessState: "restricted",
      billingInterval: "year",
    });
  });

  it.each(["trialing", "active", "past_due"] as const)(
    "keeps a %s Paddle subscription accessible",
    async (status) => {
      mockRepositories.teamSubscription.findByTeamId.mockResolvedValueOnce({
        ...baseSubscription,
        status,
      });

      expect(await makeService().getEntitlements("t_1")).toMatchObject({
        plan: "team",
        accessState: "normal",
        status,
        limits: planLimits.team,
      });
    },
  );

  it.each(["paused", "canceled"] as const)(
    "restricts a team whose Paddle subscription is %s",
    async (status) => {
      mockRepositories.teamSubscription.findByTeamId.mockResolvedValueOnce({
        ...baseSubscription,
        status,
      });

      expect(await makeService().getEntitlements("t_1")).toMatchObject({
        plan: "team",
        accessState: "restricted",
        status,
        limits: null,
      });
    },
  );

  it("returns not found when the team does not exist", async () => {
    mockRepositories.team.findById.mockResolvedValueOnce(null);

    await expect(makeService().getEntitlements("t_missing")).rejects.toMatchObject({
      status: httpStatus.NOT_FOUND,
    });
  });
});

describe("TeamPlanService.isTrialEligible", () => {
  it("is true while the team's owner has never started a trial", async () => {
    mockRepositories.teamMember.findTrialEligibleTeamIds.mockResolvedValueOnce(new Set(["t_1"]));

    expect(await makeService().isTrialEligible("t_1")).toBe(true);
    expect(mockRepositories.teamMember.findTrialEligibleTeamIds).toHaveBeenCalledWith(
      ["t_1"],
      undefined,
    );
  });

  it("is false for a team the repository leaves out: its owner used the trial, or it has none", async () => {
    mockRepositories.teamMember.findTrialEligibleTeamIds.mockResolvedValueOnce(new Set());

    expect(await makeService().isTrialEligible("t_1")).toBe(false);
  });
});

describe("TeamPlanService.setOnboardingPlan", () => {
  it("stores the plan picked during onboarding while the team has no subscription", async () => {
    await makeService().setOnboardingPlan("t_1", "business", "year");

    expect(mockRepositories.team.setOnboardingPlan).toHaveBeenCalledExactlyOnceWith(
      "t_1",
      "business",
      "year",
    );
  });

  it("rejects a team that no longer exists", async () => {
    mockRepositories.team.findById.mockResolvedValueOnce(null);

    await expect(
      makeService().setOnboardingPlan("t_missing", "solo", "month"),
    ).rejects.toMatchObject({
      status: httpStatus.NOT_FOUND,
    });
    expect(mockRepositories.team.setOnboardingPlan).not.toHaveBeenCalled();
  });

  it("refuses to overwrite the plan of a team Paddle already bills", async () => {
    mockRepositories.teamSubscription.findByTeamId.mockResolvedValueOnce(baseSubscription);

    await expect(makeService().setOnboardingPlan("t_1", "solo", "month")).rejects.toMatchObject({
      status: httpStatus.CONFLICT,
    });
    expect(mockRepositories.team.setOnboardingPlan).not.toHaveBeenCalled();
  });
});
