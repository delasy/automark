import type { Prisma, PrismaClient, TeamCapAccessProjection } from "@automark/db";
import { errors, httpStatus, planLimits } from "@automark/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  SendInviteEmailParams,
  TeamRosterServiceDeps,
} from "../../../src/services/team-roster.service.js";

const { mockPrisma, mockTx, mockRepositories, PrismaClientKnownRequestError } = await vi.hoisted(
  async () => {
    const { mockDeep } = await import("vitest-mock-extended");
    class PrismaClientKnownRequestError extends Error {
      public code: string;
      public clientVersion: string;

      public constructor(message: string, params: { code: string; clientVersion: string }) {
        super(message);
        this.code = params.code;
        this.clientVersion = params.clientVersion;
      }
    }
    return {
      mockPrisma: mockDeep<PrismaClient>(),
      mockTx: mockDeep<Prisma.TransactionClient>(),
      PrismaClientKnownRequestError,
      mockRepositories: {
        teamMember: {
          countForTeam: vi.fn<(teamId: string, tx?: unknown) => Promise<number>>(),
          findByTeamAndUser: vi.fn<(t: string, u: string, tx?: unknown) => Promise<unknown>>(),
          create: vi.fn<(data: unknown, tx?: unknown) => Promise<unknown>>(),
          createWithinLimit:
            vi.fn<(data: unknown, limit: number | null, tx?: unknown) => Promise<unknown>>(),
          updateRole: vi.fn<(t: string, u: string, r: unknown, tx?: unknown) => Promise<unknown>>(),
          deleteByTeamAndUser: vi.fn<(t: string, u: string, tx?: unknown) => Promise<void>>(),
        },
        teamInvite: {
          findById: vi.fn<(id: string, tx?: unknown) => Promise<unknown>>(),
          findByIdWithInviterAndTeam: vi.fn<(id: string, tx?: unknown) => Promise<unknown>>(),
          findPendingByTeamAndEmail:
            vi.fn<(t: string, e: string, tx?: unknown) => Promise<unknown>>(),
          countOtherUnexpiredPendingForTeam:
            vi.fn<(teamId: string, exceptEmail: string, tx?: unknown) => Promise<number>>(),
          findByToken: vi.fn<(token: string, tx?: unknown) => Promise<unknown>>(),
          create: vi.fn<(data: unknown, tx?: unknown) => Promise<unknown>>(),
          claimResend:
            vi.fn<
              (
                id: string,
                teamId: string,
                cutoff: Date,
                data: unknown,
                tx?: unknown,
              ) => Promise<boolean>
            >(),
          update: vi.fn<(id: string, data: unknown, tx?: unknown) => Promise<unknown>>(),
          deleteById: vi.fn<(id: string, tx?: unknown) => Promise<void>>(),
          deleteUnsent: vi.fn<(id: string, sentAt: Date, tx?: unknown) => Promise<void>>(),
          restoreUnsent:
            vi.fn<
              (id: string, sentAt: Date, overwritten: unknown, tx?: unknown) => Promise<void>
            >(),
        },
        team: {
          findById: vi.fn<(id: string, tx?: unknown) => Promise<unknown>>(),
          findCapAccessById:
            vi.fn<(id: string, tx?: unknown) => Promise<TeamCapAccessProjection | null>>(),
          listForUser: vi.fn<(userId: string, tx?: unknown) => Promise<unknown[]>>(),
        },
        teamSubscription: {
          findByTeamId: vi.fn<(teamId: string, tx?: unknown) => Promise<unknown>>(),
        },
        user: {
          findById: vi.fn<(id: string, tx?: unknown) => Promise<unknown>>(),
          findByEmail: vi.fn<(email: string, tx?: unknown) => Promise<unknown>>(),
          updateLastTeam:
            vi.fn<(id: string, teamId: string | null, tx?: unknown) => Promise<unknown>>(),
        },
      },
    };
  },
);

const { mockRunSequential, mockReportError } = vi.hoisted(() => ({
  mockRunSequential: vi.fn<(run: (tx: unknown) => Promise<unknown>) => Promise<unknown>>(),
  mockReportError: vi.fn(),
}));

vi.mock("../../../src/lib/error-reporting.js", () => ({ reportError: mockReportError }));

vi.mock("@automark/db", () => ({
  runNonAtomicSequence: mockRunSequential,
  prisma: mockPrisma,
  Prisma: {
    PrismaClientKnownRequestError,
  },
  repositories: mockRepositories,
  TeamRole: { owner: "owner", admin: "admin", member: "member" },
}));

const { TeamRosterService } = await import("../../../src/services/team-roster.service.js");
const { PlanLimitReachedError } = await import("../../../src/services/team-plan.service.js");

const NOW = new Date("2026-04-10T00:00:00.000Z");

const baseInvite = {
  id: "ti_1",
  teamId: "t_1",
  email: "invitee@example.com",
  role: "member" as const,
  token: "tok_1",
  invitedById: "u_owner",
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  lastSentAt: new Date("2026-04-01T00:00:00.000Z"),
  expiresAt: new Date("2026-04-08T00:00:00.000Z"),
  acceptedAt: null,
};

function subscribedAccess(
  subscription: TeamCapAccessProjection["subscription"],
): TeamCapAccessProjection {
  return { id: "t_1", subscription };
}

const teamPlanAccess = subscribedAccess({
  plan: "team",
  status: "active",
  pendingPlan: null,
  pendingEffectiveAt: null,
});

const restrictedAccess = subscribedAccess(null);

const inviteWithInviterAndTeam = {
  ...baseInvite,
  invitedBy: { id: "u_owner", name: "Olivia" },
  team: { name: "Alpha" },
};
const invitePreview = {
  ...baseInvite,
  invitedBy: { name: "Olivia" },
  team: { name: "Alpha" },
};

function makeDeps(): {
  service: InstanceType<typeof TeamRosterService>;
  sendInviteEmail: TeamRosterServiceDeps["sendInviteEmail"];
} {
  const sendInviteEmail = vi.fn<(params: SendInviteEmailParams) => Promise<void>>();
  return { service: new TeamRosterService({ sendInviteEmail }), sendInviteEmail };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRepositories.teamInvite.claimResend.mockReset().mockResolvedValue(true);
  mockRepositories.teamInvite.create.mockReset();
  mockRepositories.teamInvite.findById.mockReset();
  mockRepositories.teamInvite.findByIdWithInviterAndTeam.mockReset();
  mockRepositories.teamInvite.findPendingByTeamAndEmail.mockReset();
  mockRepositories.teamInvite.update.mockReset();
  mockRepositories.teamMember.createWithinLimit.mockReset().mockResolvedValue({ id: "tm_new" });
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  mockRepositories.team.findCapAccessById.mockReset().mockResolvedValue(teamPlanAccess);
  mockRepositories.teamInvite.countOtherUnexpiredPendingForTeam.mockReset().mockResolvedValue(0);
  mockRepositories.team.findById.mockResolvedValue({ id: "t_1" });
  mockRepositories.teamMember.countForTeam.mockResolvedValue(1);
  mockRunSequential.mockImplementation(async (cb) => {
    if (typeof cb === "function") {
      return cb(mockTx);
    }

    return cb;
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("TeamRosterService.invite", () => {
  it("creates a fresh invite, sends the email and returns the inviter-enriched row", async () => {
    mockRepositories.user.findByEmail.mockResolvedValueOnce(null);
    mockRepositories.teamInvite.findPendingByTeamAndEmail.mockResolvedValueOnce(null);
    mockRepositories.teamInvite.create.mockResolvedValueOnce(baseInvite);
    mockRepositories.teamInvite.findByIdWithInviterAndTeam.mockResolvedValueOnce(
      inviteWithInviterAndTeam,
    );

    const { service, sendInviteEmail } = makeDeps();
    const result = await service.invite("t_1", "u_owner", "invitee@example.com", "member");

    expect(mockRepositories.teamInvite.create).toHaveBeenCalledWith(
      expect.objectContaining({
        teamId: "t_1",
        email: "invitee@example.com",
        role: "member",
        invitedById: "u_owner",
        lastSentAt: NOW,
        expiresAt: new Date("2026-04-17T00:00:00.000Z"),
      }),
      mockTx,
    );
    expect(sendInviteEmail).toHaveBeenCalledWith({
      toEmail: "invitee@example.com",
      token: "tok_1",
      teamName: "Alpha",
      inviterName: "Olivia",
      role: "member",
    });
    expect(result).toBe(inviteWithInviterAndTeam);
  });

  it("throws 500 when the reloaded invite cannot be found after committing", async () => {
    mockRepositories.user.findByEmail.mockResolvedValueOnce(null);
    mockRepositories.teamInvite.findPendingByTeamAndEmail.mockResolvedValueOnce(null);
    mockRepositories.teamInvite.create.mockResolvedValueOnce(baseInvite);
    mockRepositories.teamInvite.findByIdWithInviterAndTeam.mockResolvedValueOnce(null);

    const { service } = makeDeps();
    await expect(
      service.invite("t_1", "u_owner", "invitee@example.com", "member"),
    ).rejects.toMatchObject({
      status: httpStatus.INTERNAL_SERVER_ERROR,
      message: errors.INTERNAL_SERVER_ERROR,
    });
  });

  it("maps a stored admin invite role through to the email", async () => {
    mockRepositories.user.findByEmail.mockResolvedValueOnce(null);
    mockRepositories.teamInvite.findPendingByTeamAndEmail.mockResolvedValueOnce(null);
    mockRepositories.teamInvite.create.mockResolvedValueOnce({ ...baseInvite, role: "admin" });
    mockRepositories.teamInvite.findByIdWithInviterAndTeam.mockResolvedValueOnce({
      ...inviteWithInviterAndTeam,
      role: "admin",
    });

    const { service, sendInviteEmail } = makeDeps();
    await service.invite("t_1", "u_owner", "invitee@example.com", "admin");

    expect(sendInviteEmail).toHaveBeenCalledWith(expect.objectContaining({ role: "admin" }));
  });
});

describe("TeamRosterService.invite at the plan's member cap", () => {
  it("reports an active member as such before looking at the cap", async () => {
    mockRepositories.user.findByEmail.mockResolvedValueOnce({ id: "u_existing" });
    mockRepositories.teamMember.findByTeamAndUser.mockResolvedValueOnce({ id: "tm_existing" });
    mockRepositories.team.findCapAccessById.mockResolvedValueOnce(restrictedAccess);

    const { service } = makeDeps();
    await expect(
      service.invite("t_1", "u_owner", "invitee@example.com", "member"),
    ).rejects.toMatchObject({ status: httpStatus.CONFLICT, message: errors.MEMBER_ALREADY_EXISTS });
  });
});

describe("TeamRosterService.resend", () => {
  it.each([
    ["belongs to another team", { ...baseInvite, teamId: "t_other" }],
    ["was already accepted", { ...baseInvite, acceptedAt: new Date() }],
  ])("throws 404 when the invite %s", async (_case, invite) => {
    mockRepositories.teamInvite.findById.mockResolvedValueOnce(invite);

    const { service, sendInviteEmail } = makeDeps();
    await expect(service.resend("t_1", "ti_1")).rejects.toMatchObject({
      status: httpStatus.NOT_FOUND,
      message: errors.NOT_FOUND,
    });
    expect(mockRepositories.teamInvite.claimResend).not.toHaveBeenCalled();
    expect(sendInviteEmail).not.toHaveBeenCalled();
  });
});

describe("TeamRosterService when the invite email fails", () => {
  const sendFailure = new Error("Resend send failed (503)");

  function expectEmailFailed(sent: Promise<unknown>): Promise<void> {
    return expect(sent).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.INVITE_EMAIL_FAILED,
    });
  }

  function expectCauseReported(): void {
    expect(mockReportError).toHaveBeenCalledWith(sendFailure, {
      extra: { phase: "send_team_invite", teamId: "t_1", inviteId: "ti_1" },
    });
  }

  it("deletes the invite it just created, so no un-emailed invite stays pending", async () => {
    mockRepositories.user.findByEmail.mockResolvedValueOnce(null);
    mockRepositories.teamInvite.findPendingByTeamAndEmail.mockResolvedValueOnce(null);
    mockRepositories.teamInvite.create.mockResolvedValueOnce(baseInvite);
    mockRepositories.teamInvite.findByIdWithInviterAndTeam.mockResolvedValueOnce(
      inviteWithInviterAndTeam,
    );
    const { service, sendInviteEmail } = makeDeps();
    vi.mocked(sendInviteEmail).mockRejectedValueOnce(sendFailure);

    await expectEmailFailed(service.invite("t_1", "u_owner", "invitee@example.com", "member"));

    expect(mockRepositories.teamInvite.deleteUnsent).toHaveBeenCalledWith("ti_1", NOW);
    expect(mockRepositories.teamInvite.restoreUnsent).not.toHaveBeenCalled();
    expectCauseReported();
  });

  it("puts back the role, expiry and send time of the pending invite it refreshed", async () => {
    mockRepositories.user.findByEmail.mockResolvedValueOnce(null);
    mockRepositories.teamInvite.findPendingByTeamAndEmail.mockResolvedValueOnce(baseInvite);
    mockRepositories.teamInvite.update.mockResolvedValueOnce({ ...baseInvite, role: "admin" });
    mockRepositories.teamInvite.findByIdWithInviterAndTeam.mockResolvedValueOnce({
      ...inviteWithInviterAndTeam,
      role: "admin",
    });
    const { service, sendInviteEmail } = makeDeps();
    vi.mocked(sendInviteEmail).mockRejectedValueOnce(sendFailure);

    await expectEmailFailed(service.invite("t_1", "u_owner", "invitee@example.com", "admin"));

    expect(mockRepositories.teamInvite.restoreUnsent).toHaveBeenCalledWith("ti_1", NOW, {
      role: "member",
      expiresAt: baseInvite.expiresAt,
      lastSentAt: baseInvite.lastSentAt,
    });
    expect(mockRepositories.teamInvite.deleteUnsent).not.toHaveBeenCalled();
    expectCauseReported();
  });

  it("puts back the expiry and send time of a resent invite, so the resend isn't throttled", async () => {
    mockRepositories.teamInvite.findById.mockResolvedValueOnce(baseInvite);
    mockRepositories.teamInvite.findByIdWithInviterAndTeam.mockResolvedValueOnce(
      inviteWithInviterAndTeam,
    );
    const { service, sendInviteEmail } = makeDeps();
    vi.mocked(sendInviteEmail).mockRejectedValueOnce(sendFailure);

    await expectEmailFailed(service.resend("t_1", "ti_1"));

    expect(mockRepositories.teamInvite.restoreUnsent).toHaveBeenCalledWith("ti_1", NOW, {
      expiresAt: baseInvite.expiresAt,
      lastSentAt: baseInvite.lastSentAt,
    });
    expect(mockRepositories.teamInvite.deleteUnsent).not.toHaveBeenCalled();
    expectCauseReported();
  });
});

describe("TeamRosterService.revoke", () => {
  it.each([
    ["does not exist", null],
    ["belongs to another team", { ...baseInvite, teamId: "t_other" }],
  ])("throws 404 when the invite %s", async (_case, invite) => {
    mockRepositories.teamInvite.findById.mockResolvedValueOnce(invite);

    const { service } = makeDeps();
    await expect(service.revoke("t_1", "ti_1")).rejects.toMatchObject({
      status: httpStatus.NOT_FOUND,
      message: errors.NOT_FOUND,
    });
    expect(mockRepositories.teamInvite.deleteById).not.toHaveBeenCalled();
  });
});

describe("TeamRosterService.accept", () => {
  it("creates the membership, marks the invite accepted and repoints the last team", async () => {
    mockRepositories.teamInvite.findByToken.mockResolvedValueOnce({
      ...invitePreview,
      expiresAt: new Date("2026-04-20T00:00:00.000Z"),
    });
    mockRepositories.team.findById.mockResolvedValueOnce({ id: "t_1", slug: "alpha" });
    mockRepositories.teamMember.findByTeamAndUser.mockResolvedValueOnce(null);
    mockRepositories.teamInvite.update.mockResolvedValueOnce(baseInvite);
    mockRepositories.user.updateLastTeam.mockResolvedValueOnce({ id: "u_2" });

    const { service } = makeDeps();
    const result = await service.accept("tok_1", "u_2", "Invitee@Example.com");

    expect(mockRepositories.teamMember.createWithinLimit).toHaveBeenCalledWith(
      { id: expect.any(String), teamId: "t_1", userId: "u_2", role: "member" },
      planLimits.team.members,
      mockTx,
    );
    expect(mockRepositories.teamInvite.update).toHaveBeenCalledWith(
      "ti_1",
      { acceptedAt: expect.any(Date) },
      mockTx,
    );
    expect(mockRepositories.user.updateLastTeam).toHaveBeenCalledWith("u_2", "t_1", mockTx);
    expect(result).toEqual({ teamId: "t_1", teamSlug: "alpha" });
  });

  it("creates an admin membership for an admin invite", async () => {
    mockRepositories.teamInvite.findByToken.mockResolvedValueOnce({
      ...invitePreview,
      role: "admin",
      expiresAt: new Date("2026-04-20T00:00:00.000Z"),
    });
    mockRepositories.team.findById.mockResolvedValueOnce({ id: "t_1", slug: "alpha" });
    mockRepositories.teamMember.findByTeamAndUser.mockResolvedValueOnce(null);
    mockRepositories.teamInvite.update.mockResolvedValueOnce(baseInvite);
    mockRepositories.user.updateLastTeam.mockResolvedValueOnce({ id: "u_2" });

    const { service } = makeDeps();
    await service.accept("tok_1", "u_2", "invitee@example.com");

    expect(mockRepositories.teamMember.createWithinLimit).toHaveBeenCalledWith(
      { id: expect.any(String), teamId: "t_1", userId: "u_2", role: "admin" },
      planLimits.team.members,
      mockTx,
    );
  });

  it("throws 404 when the token does not resolve", async () => {
    mockRepositories.teamInvite.findByToken.mockResolvedValueOnce(null);

    const { service } = makeDeps();
    await expect(service.accept("tok_x", "u_2", "invitee@example.com")).rejects.toMatchObject({
      status: httpStatus.NOT_FOUND,
      message: errors.NOT_FOUND,
    });
  });

  it("throws 404 when the team no longer exists", async () => {
    mockRepositories.teamInvite.findByToken.mockResolvedValueOnce(invitePreview);
    mockRepositories.team.findById.mockResolvedValueOnce(null);

    const { service } = makeDeps();
    await expect(service.accept("tok_1", "u_2", "invitee@example.com")).rejects.toMatchObject({
      status: httpStatus.NOT_FOUND,
      message: errors.NOT_FOUND,
    });
  });

  it("is an idempotent no-op success when the user is already a member", async () => {
    mockRepositories.teamInvite.findByToken.mockResolvedValueOnce(invitePreview);
    mockRepositories.team.findById.mockResolvedValueOnce({ id: "t_1", slug: "alpha" });
    mockRepositories.teamMember.findByTeamAndUser.mockResolvedValueOnce({ id: "tm_existing" });
    mockRepositories.teamInvite.update.mockResolvedValueOnce(baseInvite);

    const { service } = makeDeps();
    const result = await service.accept("tok_1", "u_2", "invitee@example.com");

    expect(mockRepositories.teamMember.createWithinLimit).not.toHaveBeenCalled();
    expect(mockRepositories.teamInvite.update).toHaveBeenCalledWith(
      "ti_1",
      { acceptedAt: expect.any(Date) },
      mockTx,
    );
    expect(result).toEqual({ teamId: "t_1", teamSlug: "alpha" });
  });

  it("does not re-mark an already-accepted invite when the member re-clicks", async () => {
    mockRepositories.teamInvite.findByToken.mockResolvedValueOnce({
      ...invitePreview,
      acceptedAt: new Date("2026-04-05T00:00:00.000Z"),
    });
    mockRepositories.team.findById.mockResolvedValueOnce({ id: "t_1", slug: "alpha" });
    mockRepositories.teamMember.findByTeamAndUser.mockResolvedValueOnce({ id: "tm_existing" });

    const { service } = makeDeps();
    const result = await service.accept("tok_1", "u_2", "invitee@example.com");

    expect(mockRepositories.teamInvite.update).not.toHaveBeenCalled();
    expect(result).toEqual({ teamId: "t_1", teamSlug: "alpha" });
  });

  it("throws 409 when the invite was already accepted and the user is not a member", async () => {
    mockRepositories.teamInvite.findByToken.mockResolvedValueOnce({
      ...invitePreview,
      acceptedAt: new Date("2026-04-05T00:00:00.000Z"),
    });
    mockRepositories.team.findById.mockResolvedValueOnce({ id: "t_1", slug: "alpha" });
    mockRepositories.teamMember.findByTeamAndUser.mockResolvedValueOnce(null);

    const { service } = makeDeps();
    await expect(service.accept("tok_1", "u_2", "invitee@example.com")).rejects.toMatchObject({
      status: httpStatus.CONFLICT,
      message: errors.INVITE_ALREADY_ACCEPTED,
    });
  });

  it("caps the membership at a scheduled downgrade's smaller member cap", async () => {
    mockRepositories.teamInvite.findByToken.mockResolvedValueOnce({
      ...invitePreview,
      expiresAt: new Date("2026-04-20T00:00:00.000Z"),
    });
    mockRepositories.team.findById.mockResolvedValueOnce({ id: "t_1", slug: "alpha" });
    mockRepositories.teamMember.findByTeamAndUser.mockResolvedValueOnce(null);
    mockRepositories.team.findCapAccessById.mockResolvedValueOnce(
      subscribedAccess({
        plan: "business",
        status: "active",
        pendingPlan: "team",
        pendingEffectiveAt: new Date("2026-05-01T00:00:00.000Z"),
      }),
    );
    mockRepositories.teamInvite.update.mockResolvedValueOnce(baseInvite);
    mockRepositories.user.updateLastTeam.mockResolvedValueOnce({ id: "u_2" });

    const { service } = makeDeps();
    await service.accept("tok_1", "u_2", "invitee@example.com");

    expect(mockRepositories.teamMember.createWithinLimit).toHaveBeenCalledWith(
      { id: expect.any(String), teamId: "t_1", userId: "u_2", role: "member" },
      planLimits.team.members,
      mockTx,
    );
  });
});

describe("TeamRosterService.invite under a scheduled downgrade", () => {
  const DOWNGRADE_AT = new Date("2026-05-01T00:00:00.000Z");

  function stubFreshInvite(): void {
    mockRepositories.user.findByEmail.mockResolvedValueOnce(null);
    mockRepositories.teamInvite.findPendingByTeamAndEmail.mockResolvedValueOnce(null);
    mockRepositories.teamInvite.create.mockResolvedValueOnce(baseInvite);
    mockRepositories.teamInvite.findByIdWithInviterAndTeam.mockResolvedValueOnce(
      inviteWithInviterAndTeam,
    );
  }

  function businessDowngradingTo(pendingPlan: "solo" | "team"): void {
    mockRepositories.team.findCapAccessById.mockResolvedValueOnce(
      subscribedAccess({
        plan: "business",
        status: "active",
        pendingPlan,
        pendingEffectiveAt: DOWNGRADE_AT,
      }),
    );
  }

  it("refuses an invite past the downgrade's smaller cap and names the downgrade", async () => {
    stubFreshInvite();
    businessDowngradingTo("team");
    mockRepositories.teamMember.countForTeam.mockResolvedValueOnce(4);
    mockRepositories.teamInvite.countOtherUnexpiredPendingForTeam.mockResolvedValueOnce(1);

    const { service, sendInviteEmail } = makeDeps();
    const refused = service.invite("t_1", "u_owner", "invitee@example.com", "member");

    await expect(refused).rejects.toBeInstanceOf(PlanLimitReachedError);
    await expect(refused).rejects.toMatchObject({
      status: httpStatus.CONFLICT,
      message: errors.PLAN_LIMIT_REACHED,
      plan: "business",
      scheduledDowngrade: { plan: "team", effectiveAt: DOWNGRADE_AT },
    });
    expect(mockRepositories.teamInvite.create).not.toHaveBeenCalled();
    expect(sendInviteEmail).not.toHaveBeenCalled();
  });

  it("sends an invite that still fits the downgrade's smaller cap", async () => {
    stubFreshInvite();
    businessDowngradingTo("team");
    mockRepositories.teamMember.countForTeam.mockResolvedValueOnce(3);
    mockRepositories.teamInvite.countOtherUnexpiredPendingForTeam.mockResolvedValueOnce(1);

    const { service, sendInviteEmail } = makeDeps();
    await service.invite("t_1", "u_owner", "invitee@example.com", "member");

    expect(mockRepositories.teamInvite.create).toHaveBeenCalledTimes(1);
    expect(sendInviteEmail).toHaveBeenCalledTimes(1);
  });

  it("names no downgrade when the plan's own cap refuses", async () => {
    stubFreshInvite();
    mockRepositories.teamMember.countForTeam.mockResolvedValueOnce(5);

    const { service } = makeDeps();
    await expect(
      service.invite("t_1", "u_owner", "invitee@example.com", "member"),
    ).rejects.toMatchObject({ plan: "team", scheduledDowngrade: null });
  });
});

describe("TeamRosterService member changes", () => {
  type Roster = ReturnType<typeof makeDeps>["service"];

  it.each([
    ["changeMemberRole", (roster: Roster) => roster.changeMemberRole("t_1", "u_x", "admin")],
    ["removeMember", (roster: Roster) => roster.removeMember("t_1", "u_x", "u_owner")],
    ["leave", (roster: Roster) => roster.leave("t_1", "u_x")],
  ])("%s throws 404 when the target is not a member", async (_method, change) => {
    mockRepositories.teamMember.findByTeamAndUser.mockResolvedValueOnce(null);

    const { service } = makeDeps();
    await expect(change(service)).rejects.toMatchObject({
      status: httpStatus.NOT_FOUND,
      message: errors.NOT_FOUND,
    });
    expect(mockRepositories.teamMember.updateRole).not.toHaveBeenCalled();
    expect(mockRepositories.teamMember.deleteByTeamAndUser).not.toHaveBeenCalled();
  });
});

describe("TeamRosterService.removeMember", () => {
  it("removes a non-owner member and repoints their last team when it pointed here", async () => {
    mockRepositories.teamMember.findByTeamAndUser.mockResolvedValueOnce({ role: "member" });
    mockRepositories.user.findById.mockResolvedValueOnce({ id: "u_2", lastTeamId: "t_1" });
    mockRepositories.team.listForUser.mockResolvedValueOnce([{ id: "t_2" }]);

    const { service } = makeDeps();
    await service.removeMember("t_1", "u_2", "u_owner");

    expect(mockRepositories.teamMember.deleteByTeamAndUser).toHaveBeenCalledWith(
      "t_1",
      "u_2",
      mockTx,
    );
    expect(mockRepositories.user.updateLastTeam).toHaveBeenCalledWith("u_2", "t_2", mockTx);
  });

  it("leaves last team untouched when the removed member's last team was elsewhere", async () => {
    mockRepositories.teamMember.findByTeamAndUser.mockResolvedValueOnce({ role: "member" });
    mockRepositories.user.findById.mockResolvedValueOnce({ id: "u_2", lastTeamId: "t_other" });

    const { service } = makeDeps();
    await service.removeMember("t_1", "u_2", "u_owner");

    expect(mockRepositories.teamMember.deleteByTeamAndUser).toHaveBeenCalledTimes(1);
    expect(mockRepositories.user.updateLastTeam).not.toHaveBeenCalled();
  });

  it("refuses removing the team's owner and removes no one", async () => {
    mockRepositories.teamMember.findByTeamAndUser.mockResolvedValueOnce({ role: "owner" });

    const { service } = makeDeps();
    await expect(service.removeMember("t_1", "u_owner", "u_admin")).rejects.toMatchObject({
      status: httpStatus.FORBIDDEN,
      message: errors.OWNER_IMMUTABLE,
    });

    expect(mockRepositories.teamMember.deleteByTeamAndUser).not.toHaveBeenCalled();
  });
});

describe("TeamRosterService.leave", () => {
  it("skips repointing when the user record is missing", async () => {
    mockRepositories.teamMember.findByTeamAndUser.mockResolvedValueOnce({ role: "member" });
    mockRepositories.user.findById.mockResolvedValueOnce(null);

    const { service } = makeDeps();
    await service.leave("t_1", "u_2");

    expect(mockRepositories.user.updateLastTeam).not.toHaveBeenCalled();
  });

  it("refuses the owner's leave and removes no one", async () => {
    mockRepositories.teamMember.findByTeamAndUser.mockResolvedValueOnce({ role: "owner" });

    const { service } = makeDeps();
    await expect(service.leave("t_1", "u_owner")).rejects.toMatchObject({
      status: httpStatus.FORBIDDEN,
      message: errors.OWNER_IMMUTABLE,
    });

    expect(mockRepositories.teamMember.deleteByTeamAndUser).not.toHaveBeenCalled();
  });
});
