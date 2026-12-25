import type { Prisma, Team, TeamSubscription, TeamWithViewerAccess, User } from "@huglead/db";
import { errors, httpStatus, limits } from "@huglead/shared/constants";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import type { TeamServiceDeps } from "../../../src/services/team.service.js";

interface NewTeam {
  id: string;
  name: string;
  slug: string;
}

const { mockTx, mockRepositories, mockReportError, mockRunSequential } = await vi.hoisted(
  async () => {
    const { mockDeep } = await import("vitest-mock-extended");

    return {
      mockTx: mockDeep<Prisma.TransactionClient>(),
      mockReportError: vi.fn(),
      mockRunSequential: vi.fn<(run: (tx: unknown) => Promise<unknown>) => Promise<unknown>>(),
      mockRepositories: {
        team: {
          listForUser: vi.fn<(userId: string, tx?: unknown) => Promise<unknown[]>>(),
          listWithAccessAndLastTeamForUser:
            vi.fn<
              (
                userId: string,
              ) => Promise<{ lastTeamId: string | null; teams: TeamWithViewerAccess[] }>
            >(),
          findById: vi.fn<(id: string, tx?: unknown) => Promise<unknown>>(),
          countActiveBySlug:
            vi.fn<(slug: string, exclude: string | undefined, tx?: unknown) => Promise<number>>(),
          create: vi.fn<(data: unknown, tx?: unknown) => Promise<unknown>>(),
          createForOwnerWithinLimit:
            vi.fn<
              (data: NewTeam, userId: string, limit: number, tx?: unknown) => Promise<unknown>
            >(),
          update: vi.fn<(id: string, data: unknown, tx?: unknown) => Promise<unknown>>(),
          softDelete: vi.fn<(id: string, tx?: unknown) => Promise<void>>(),
        },
        teamMember: {
          deleteByTeam: vi.fn<(teamId: string, tx?: unknown) => Promise<void>>(),
        },
        teamSubscription: {
          create: vi.fn<(data: unknown, tx?: unknown) => Promise<unknown>>(),
          findByTeamId: vi.fn<(teamId: string, tx?: unknown) => Promise<TeamSubscription | null>>(),
          update: vi.fn<(id: string, data: unknown, tx?: unknown) => Promise<unknown>>(),
        },
        user: {
          findById: vi.fn<(id: string, tx?: unknown) => Promise<unknown>>(),
          updateLastTeam:
            vi.fn<(id: string, teamId: string | null, tx?: unknown) => Promise<unknown>>(),
        },
      },
    };
  },
);

vi.mock("../../../src/lib/error-reporting.js", () => ({ reportError: mockReportError }));

vi.mock("@huglead/db", () => ({
  runNonAtomicSequence: mockRunSequential,
  repositories: mockRepositories,
  TeamRole: { owner: "owner", admin: "admin", member: "member" },
}));

const { TeamService } = await import("../../../src/services/team.service.js");

const baseTeam: Team = {
  id: "t_1",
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

const otherTeam: Team = { ...baseTeam, id: "t_2", slug: "beta" };

const baseTeamWithRole = { ...baseTeam, members: [{ role: "owner" as const }] };

const baseUser: User = {
  id: "u_1",
  name: "Alice",
  email: "alice@example.com",
  emailVerified: true,
  image: null,
  lastTeamId: "t_1",
  paddleCustomerId: null,
  trialUsedAt: null,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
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

const paddle = mockDeep<TeamServiceDeps["paddle"]>();
const teamLogo = mockDeep<TeamServiceDeps["teamLogo"]>();

function makeTeamService(): InstanceType<typeof TeamService> {
  return new TeamService({ paddle, teamLogo });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRepositories.team.createForOwnerWithinLimit.mockImplementation(
    async (data, userId, limit, tx) => {
      const teams = await mockRepositories.team.listForUser(userId, tx);

      if (teams.length >= limit) {
        return null;
      }

      return mockRepositories.team.create(data, tx);
    },
  );
  mockRepositories.teamSubscription.findByTeamId.mockResolvedValue(null);
  paddle.cancelSubscriptionImmediately.mockResolvedValue({
    customerId: "ctm_buyer",
    status: "canceled",
    priceId: "pri_team",
    currentPeriodStart: new Date("2026-07-01T00:00:00.000Z"),
    currentPeriodEnd: new Date("2026-08-01T00:00:00.000Z"),
    scheduledChange: null,
  });
  mockRunSequential.mockImplementation(async (cb) => {
    if (typeof cb === "function") {
      return cb(mockTx);
    }

    return cb;
  });
});

describe("TeamService.create", () => {
  it("creates the team for its owner and makes it their last team, with no subscription", async () => {
    mockRepositories.team.listForUser.mockResolvedValueOnce([]);
    mockRepositories.team.countActiveBySlug.mockResolvedValueOnce(0);
    mockRepositories.team.create.mockResolvedValueOnce(baseTeam);

    await expect(makeTeamService().create("u_1", "Alpha", "alpha")).resolves.toBe(baseTeam);

    expect(mockRepositories.team.createForOwnerWithinLimit).toHaveBeenCalledWith(
      { id: expect.any(String), name: "Alpha", slug: "alpha" },
      "u_1",
      limits.MAX_TEAMS_PER_USER,
      mockTx,
    );
    expect(mockRepositories.user.updateLastTeam).toHaveBeenCalledWith("u_1", "t_1", mockTx);
    expect(mockRepositories.teamSubscription.create).not.toHaveBeenCalled();
  });

  it("gives an E2E fixture team an active monthly Team subscription for one month", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-31T12:00:00.000Z"));
    mockRepositories.team.listForUser.mockResolvedValueOnce([]);
    mockRepositories.team.create.mockResolvedValueOnce(baseTeam);

    try {
      await makeTeamService().create("u_1", "Alpha", "alpha", { fixtureSubscription: true });
    } finally {
      vi.useRealTimers();
    }

    expect(mockRepositories.teamSubscription.create).toHaveBeenCalledExactlyOnceWith(
      {
        teamId: "t_1",
        plan: "team",
        paddleSubscriptionId: "sub_e2e_t_1",
        status: "active",
        billingInterval: "month",
        currentPeriodStart: new Date("2026-10-31T12:00:00.000Z"),
        currentPeriodEnd: new Date("2026-12-01T12:00:00.000Z"),
      },
      mockTx,
    );
  });

  it("throws 400 INVALID_DATA when the slug format is invalid", async () => {
    await expect(makeTeamService().create("u_1", "Alpha", "-bad-")).rejects.toMatchObject({
      status: httpStatus.BAD_REQUEST,
      message: errors.INVALID_DATA,
    });
    expect(mockRunSequential).not.toHaveBeenCalled();
  });

  it("throws 409 CONFLICT when the user is at the team limit", async () => {
    mockRepositories.team.countActiveBySlug.mockResolvedValueOnce(0);
    mockRepositories.team.listForUser.mockResolvedValueOnce(
      new Array<unknown>(limits.MAX_TEAMS_PER_USER).fill(baseTeamWithRole),
    );

    await expect(makeTeamService().create("u_1", "Alpha", "alpha")).rejects.toMatchObject({
      status: httpStatus.CONFLICT,
      message: errors.CONFLICT,
    });
    expect(mockRepositories.team.create).not.toHaveBeenCalled();
  });
});

describe("TeamService.ensureForUser", () => {
  const ownedTeam: TeamWithViewerAccess = {
    ...baseTeam,
    members: [{ role: "owner" }],
    subscription: null,
  };
  const noTeams = { lastTeamId: null, teams: [] };

  it("tries another slug when the first one is taken", async () => {
    mockRepositories.team.listWithAccessAndLastTeamForUser
      .mockResolvedValueOnce(noTeams)
      .mockResolvedValueOnce(noTeams)
      .mockResolvedValueOnce({ lastTeamId: "t_1", teams: [ownedTeam] });
    mockRepositories.team.createForOwnerWithinLimit
      .mockReset()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(baseTeam);

    await expect(makeTeamService().ensureForUser("u_1", "Alice")).resolves.toBe(ownedTeam);

    const tried = mockRepositories.team.createForOwnerWithinLimit.mock.calls.map(([data]) => data);
    expect(tried[0]).toEqual({
      id: expect.any(String),
      name: "Alice's team",
      slug: expect.stringMatching(/^team-[0-9a-f]{8}$/),
    });
    expect(new Set(tried.map(({ slug }) => slug)).size).toBe(2);
  });

  it("returns the team a parallel call created first instead of adding one", async () => {
    mockRepositories.team.listWithAccessAndLastTeamForUser
      .mockResolvedValueOnce(noTeams)
      .mockResolvedValueOnce({ lastTeamId: null, teams: [ownedTeam] });
    mockRepositories.team.createForOwnerWithinLimit.mockReset().mockResolvedValueOnce(null);

    await expect(makeTeamService().ensureForUser("u_1", "Alice")).resolves.toBe(ownedTeam);

    expect(mockRepositories.team.createForOwnerWithinLimit).toHaveBeenCalledTimes(1);
    expect(mockRepositories.user.updateLastTeam).not.toHaveBeenCalled();
  });

  it("fails instead of retrying forever when every slug is taken", async () => {
    mockRepositories.team.listWithAccessAndLastTeamForUser.mockResolvedValue(noTeams);
    mockRepositories.team.createForOwnerWithinLimit.mockReset().mockResolvedValue(null);

    await expect(makeTeamService().ensureForUser("u_1", "Alice")).rejects.toThrow("No free slug");
  });
});

describe("TeamService.update", () => {
  it("updates the name only when no slug is provided", async () => {
    mockRepositories.team.findById.mockResolvedValueOnce(baseTeam);
    const updated = { ...baseTeam, name: "Renamed" };
    mockRepositories.team.update.mockResolvedValueOnce(updated);

    const result = await makeTeamService().update("t_1", { name: "Renamed" });

    expect(mockRepositories.team.update).toHaveBeenCalledWith("t_1", { name: "Renamed" }, mockTx);
    expect(mockRepositories.team.countActiveBySlug).not.toHaveBeenCalled();
    expect(result).toBe(updated);
  });

  it("re-checks uniqueness and updates the slug when it changes", async () => {
    mockRepositories.team.findById.mockResolvedValueOnce(baseTeam);
    mockRepositories.team.countActiveBySlug.mockResolvedValueOnce(0);
    const updated = { ...baseTeam, slug: "beta" };
    mockRepositories.team.update.mockResolvedValueOnce(updated);

    const result = await makeTeamService().update("t_1", { slug: "beta" });

    expect(mockRepositories.team.countActiveBySlug).toHaveBeenCalledWith("beta", "t_1", mockTx);
    expect(mockRepositories.team.update).toHaveBeenCalledWith("t_1", { slug: "beta" }, mockTx);
    expect(result).toBe(updated);
  });

  it("skips the uniqueness check when the slug is unchanged", async () => {
    mockRepositories.team.findById.mockResolvedValueOnce(baseTeam);
    mockRepositories.team.update.mockResolvedValueOnce(baseTeam);

    await makeTeamService().update("t_1", { slug: "alpha" });

    expect(mockRepositories.team.countActiveBySlug).not.toHaveBeenCalled();
    expect(mockRepositories.team.update).toHaveBeenCalledWith("t_1", { slug: "alpha" }, mockTx);
  });

  it("throws 404 NOT_FOUND when the team does not exist", async () => {
    mockRepositories.team.findById.mockResolvedValueOnce(null);

    await expect(makeTeamService().update("t_missing", { name: "X" })).rejects.toMatchObject({
      status: httpStatus.NOT_FOUND,
      message: errors.NOT_FOUND,
    });
    expect(mockRepositories.team.update).not.toHaveBeenCalled();
  });
});

function stubDeletableTeam(): void {
  mockRepositories.team.findById.mockResolvedValueOnce(baseTeam);
  mockRepositories.team.listForUser.mockResolvedValueOnce([baseTeamWithRole, otherTeam]);
  mockRepositories.teamMember.deleteByTeam.mockResolvedValueOnce(undefined);
  mockRepositories.team.softDelete.mockResolvedValueOnce(undefined);
  mockRepositories.user.findById.mockResolvedValueOnce({ ...baseUser, lastTeamId: "t_2" });
}

describe("TeamService.softDelete", () => {
  it("soft-deletes the team and its members and reassigns last team when it was current", async () => {
    mockRepositories.team.findById.mockResolvedValueOnce(baseTeam);
    mockRepositories.team.listForUser.mockResolvedValueOnce([baseTeamWithRole, otherTeam]);
    mockRepositories.teamMember.deleteByTeam.mockResolvedValueOnce(undefined);
    mockRepositories.team.softDelete.mockResolvedValueOnce(undefined);
    mockRepositories.user.findById.mockResolvedValueOnce(baseUser);
    mockRepositories.user.updateLastTeam.mockResolvedValueOnce(baseUser);

    await makeTeamService().softDelete("t_1", "u_1");

    expect(mockRunSequential).toHaveBeenCalledTimes(1);
    expect(mockRepositories.teamMember.deleteByTeam).toHaveBeenCalledWith("t_1", mockTx);
    expect(mockRepositories.team.softDelete).toHaveBeenCalledWith("t_1", mockTx);
    expect(mockRepositories.user.updateLastTeam).toHaveBeenCalledWith("u_1", "t_2", mockTx);
  });

  it("throws 409 CONFLICT and deletes nothing when it is the user's only team", async () => {
    mockRepositories.team.findById.mockResolvedValueOnce(baseTeam);
    mockRepositories.team.listForUser.mockResolvedValueOnce([baseTeamWithRole]);

    await expect(makeTeamService().softDelete("t_1", "u_1")).rejects.toMatchObject({
      status: httpStatus.CONFLICT,
      message: errors.CONFLICT,
    });
    expect(mockRepositories.team.softDelete).not.toHaveBeenCalled();
    expect(paddle.cancelSubscriptionImmediately).not.toHaveBeenCalled();
  });

  it("leaves last team untouched when the deleted team was not the user's last", async () => {
    mockRepositories.team.findById.mockResolvedValueOnce(baseTeam);
    mockRepositories.team.listForUser.mockResolvedValueOnce([baseTeamWithRole, otherTeam]);
    mockRepositories.teamMember.deleteByTeam.mockResolvedValueOnce(undefined);
    mockRepositories.team.softDelete.mockResolvedValueOnce(undefined);
    mockRepositories.user.findById.mockResolvedValueOnce({ ...baseUser, lastTeamId: "t_2" });

    await makeTeamService().softDelete("t_1", "u_1");

    expect(mockRepositories.team.softDelete).toHaveBeenCalledWith("t_1", mockTx);
    expect(mockRepositories.user.updateLastTeam).not.toHaveBeenCalled();
  });

  it("keeps the team deleted and reports a membership cleanup failure", async () => {
    stubDeletableTeam();
    const err = new Error("membership cleanup failed");
    mockRepositories.teamMember.deleteByTeam.mockReset().mockRejectedValueOnce(err);

    await expect(makeTeamService().softDelete("t_1", "u_1")).resolves.toBeUndefined();

    expect(mockReportError).toHaveBeenCalledWith(err, {
      extra: { op: "team-membership-delete", teamId: "t_1" },
    });
  });

  it("keeps the team deleted and reports a logo that could not be cleared", async () => {
    stubDeletableTeam();
    const err = new Error("logo cleanup failed");
    teamLogo.remove.mockRejectedValueOnce(err);

    await expect(makeTeamService().softDelete("t_1", "u_1")).resolves.toBeUndefined();

    expect(mockReportError).toHaveBeenCalledWith(err, {
      extra: { op: "team-logo-remove", teamId: "t_1" },
    });
  });

  it("throws 404 NOT_FOUND when the team does not exist", async () => {
    mockRepositories.team.findById.mockResolvedValueOnce(null);

    await expect(makeTeamService().softDelete("t_missing", "u_1")).rejects.toMatchObject({
      status: httpStatus.NOT_FOUND,
      message: errors.NOT_FOUND,
    });
    expect(mockRepositories.team.softDelete).not.toHaveBeenCalled();
  });

  it("leaves Paddle alone when the team has no subscription", async () => {
    stubDeletableTeam();

    await makeTeamService().softDelete("t_1", "u_1");

    expect(paddle.cancelSubscriptionImmediately).not.toHaveBeenCalled();
    expect(mockRepositories.teamSubscription.update).not.toHaveBeenCalled();
  });

  it("cancels the Paddle subscription immediately and marks the row canceled", async () => {
    stubDeletableTeam();
    mockRepositories.teamSubscription.findByTeamId.mockResolvedValue(baseSubscription);

    await makeTeamService().softDelete("t_1", "u_1");

    expect(mockRepositories.teamSubscription.findByTeamId).toHaveBeenCalledWith("t_1", mockTx);
    expect(paddle.cancelSubscriptionImmediately).toHaveBeenCalledWith("sub_1");
    expect(mockRepositories.teamSubscription.update).toHaveBeenCalledWith("ts_1", {
      status: "canceled",
      pendingCancel: false,
      pendingEffectiveAt: null,
    });
  });

  it("cancels only after the deletion has committed", async () => {
    stubDeletableTeam();
    mockRepositories.teamSubscription.findByTeamId.mockResolvedValue(baseSubscription);

    await makeTeamService().softDelete("t_1", "u_1");

    const softDeleteOrder = mockRepositories.team.softDelete.mock.invocationCallOrder[0] ?? 0;
    const cancelOrder =
      paddle.cancelSubscriptionImmediately.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY;

    expect(softDeleteOrder).toBeLessThan(cancelOrder);
  });

  it("skips a subscription Paddle has already canceled", async () => {
    stubDeletableTeam();
    mockRepositories.teamSubscription.findByTeamId.mockResolvedValue({
      ...baseSubscription,
      status: "canceled",
    });

    await makeTeamService().softDelete("t_1", "u_1");

    expect(paddle.cancelSubscriptionImmediately).not.toHaveBeenCalled();
  });

  it("keeps the team deleted and reports to error tracking when Paddle refuses the cancel", async () => {
    stubDeletableTeam();
    mockRepositories.teamSubscription.findByTeamId.mockResolvedValue(baseSubscription);
    paddle.cancelSubscriptionImmediately.mockRejectedValueOnce(new Error("paddle down"));

    await expect(makeTeamService().softDelete("t_1", "u_1")).resolves.toBeUndefined();

    expect(mockRepositories.team.softDelete).toHaveBeenCalledWith("t_1", mockTx);
    expect(mockRepositories.teamSubscription.update).not.toHaveBeenCalled();
    expect(mockReportError).toHaveBeenCalledWith(expect.any(Error), {
      extra: {
        phase: "team_delete_subscription_cancel",
        teamId: "t_1",
        paddleSubscriptionId: "sub_1",
      },
    });
  });
});
