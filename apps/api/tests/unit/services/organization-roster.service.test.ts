import type { Prisma, PrismaClient } from "@huglead/db";
import { errors, httpStatus } from "@huglead/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  OrganizationRosterServiceDeps,
  SendInviteEmailParams,
} from "../../../src/services/organization-roster.service.js";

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
        organizationMember: {
          findByOrganizationAndUser:
            vi.fn<(t: string, u: string, tx?: unknown) => Promise<unknown>>(),
          create: vi.fn<(data: unknown, tx?: unknown) => Promise<unknown>>(),
          createWithinLimit:
            vi.fn<(data: unknown, limit: number | null, tx?: unknown) => Promise<unknown>>(),
          updateRole: vi.fn<(t: string, u: string, r: unknown, tx?: unknown) => Promise<unknown>>(),
          deleteByOrganizationAndUser:
            vi.fn<(t: string, u: string, tx?: unknown) => Promise<void>>(),
        },
        organizationInvite: {
          findById: vi.fn<(id: string, tx?: unknown) => Promise<unknown>>(),
          findByIdWithInviterAndOrganization:
            vi.fn<(id: string, tx?: unknown) => Promise<unknown>>(),
          findPendingByOrganizationAndEmail:
            vi.fn<(t: string, e: string, tx?: unknown) => Promise<unknown>>(),
          findByToken: vi.fn<(token: string, tx?: unknown) => Promise<unknown>>(),
          create: vi.fn<(data: unknown, tx?: unknown) => Promise<unknown>>(),
          claimResend:
            vi.fn<
              (
                id: string,
                organizationId: string,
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
        organization: {
          findById: vi.fn<(id: string, tx?: unknown) => Promise<unknown>>(),
          listForUser: vi.fn<(userId: string, tx?: unknown) => Promise<unknown[]>>(),
        },
        organizationSubscription: {
          findByOrganizationId: vi.fn<(organizationId: string, tx?: unknown) => Promise<unknown>>(),
        },
        user: {
          findById: vi.fn<(id: string, tx?: unknown) => Promise<unknown>>(),
          findByEmail: vi.fn<(email: string, tx?: unknown) => Promise<unknown>>(),
          updateLastOrganization:
            vi.fn<(id: string, organizationId: string | null, tx?: unknown) => Promise<unknown>>(),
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

vi.mock("@huglead/db", () => ({
  runNonAtomicSequence: mockRunSequential,
  prisma: mockPrisma,
  Prisma: {
    PrismaClientKnownRequestError,
  },
  repositories: mockRepositories,
  OrganizationRole: { owner: "owner", admin: "admin", member: "member" },
}));

const { OrganizationRosterService } =
  await import("../../../src/services/organization-roster.service.js");

const NOW = new Date("2026-04-10T00:00:00.000Z");

const baseInvite = {
  id: "ti_1",
  organizationId: "t_1",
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

const inviteWithInviterAndOrganization = {
  ...baseInvite,
  invitedBy: { id: "u_owner", name: "Olivia" },
  organization: { name: "Alpha" },
};
const invitePreview = {
  ...baseInvite,
  invitedBy: { name: "Olivia" },
  organization: { name: "Alpha" },
};

function makeDeps(): {
  service: InstanceType<typeof OrganizationRosterService>;
  sendInviteEmail: OrganizationRosterServiceDeps["sendInviteEmail"];
} {
  const sendInviteEmail = vi.fn<(params: SendInviteEmailParams) => Promise<void>>();
  return { service: new OrganizationRosterService({ sendInviteEmail }), sendInviteEmail };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRepositories.organizationInvite.claimResend.mockReset().mockResolvedValue(true);
  mockRepositories.organizationInvite.create.mockReset();
  mockRepositories.organizationInvite.findById.mockReset();
  mockRepositories.organizationInvite.findByIdWithInviterAndOrganization.mockReset();
  mockRepositories.organizationInvite.findPendingByOrganizationAndEmail.mockReset();
  mockRepositories.organizationInvite.update.mockReset();
  mockRepositories.organizationMember.createWithinLimit
    .mockReset()
    .mockResolvedValue({ id: "tm_new" });
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  mockRepositories.organizationSubscription.findByOrganizationId
    .mockReset()
    .mockResolvedValue({ status: "active" });
  mockRepositories.organization.findById.mockResolvedValue({ id: "t_1" });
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

describe("OrganizationRosterService.invite", () => {
  it("creates a fresh invite, sends the email and returns the inviter-enriched row", async () => {
    mockRepositories.user.findByEmail.mockResolvedValueOnce(null);
    mockRepositories.organizationInvite.findPendingByOrganizationAndEmail.mockResolvedValueOnce(
      null,
    );
    mockRepositories.organizationInvite.create.mockResolvedValueOnce(baseInvite);
    mockRepositories.organizationInvite.findByIdWithInviterAndOrganization.mockResolvedValueOnce(
      inviteWithInviterAndOrganization,
    );

    const { service, sendInviteEmail } = makeDeps();
    const result = await service.invite("t_1", "u_owner", "invitee@example.com", "member");

    expect(mockRepositories.organizationInvite.create).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: "t_1",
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
      organizationName: "Alpha",
      inviterName: "Olivia",
      role: "member",
    });
    expect(result).toBe(inviteWithInviterAndOrganization);
  });

  it("throws 500 when the reloaded invite cannot be found after committing", async () => {
    mockRepositories.user.findByEmail.mockResolvedValueOnce(null);
    mockRepositories.organizationInvite.findPendingByOrganizationAndEmail.mockResolvedValueOnce(
      null,
    );
    mockRepositories.organizationInvite.create.mockResolvedValueOnce(baseInvite);
    mockRepositories.organizationInvite.findByIdWithInviterAndOrganization.mockResolvedValueOnce(
      null,
    );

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
    mockRepositories.organizationInvite.findPendingByOrganizationAndEmail.mockResolvedValueOnce(
      null,
    );
    mockRepositories.organizationInvite.create.mockResolvedValueOnce({
      ...baseInvite,
      role: "admin",
    });
    mockRepositories.organizationInvite.findByIdWithInviterAndOrganization.mockResolvedValueOnce({
      ...inviteWithInviterAndOrganization,
      role: "admin",
    });

    const { service, sendInviteEmail } = makeDeps();
    await service.invite("t_1", "u_owner", "invitee@example.com", "admin");

    expect(sendInviteEmail).toHaveBeenCalledWith(expect.objectContaining({ role: "admin" }));
  });
});

describe("OrganizationRosterService.invite without a live subscription", () => {
  it("reports an active member as such before looking at the subscription", async () => {
    mockRepositories.user.findByEmail.mockResolvedValueOnce({ id: "u_existing" });
    mockRepositories.organizationMember.findByOrganizationAndUser.mockResolvedValueOnce({
      id: "tm_existing",
    });
    mockRepositories.organizationSubscription.findByOrganizationId.mockResolvedValueOnce(null);

    const { service } = makeDeps();
    await expect(
      service.invite("t_1", "u_owner", "invitee@example.com", "member"),
    ).rejects.toMatchObject({ status: httpStatus.CONFLICT, message: errors.MEMBER_ALREADY_EXISTS });
  });

  it("refuses the invite with 402 and emails nobody", async () => {
    mockRepositories.user.findByEmail.mockResolvedValueOnce(null);
    mockRepositories.organizationSubscription.findByOrganizationId.mockResolvedValueOnce({
      status: "canceled",
    });

    const { service, sendInviteEmail } = makeDeps();
    await expect(
      service.invite("t_1", "u_owner", "invitee@example.com", "member"),
    ).rejects.toMatchObject({
      status: httpStatus.PAYMENT_REQUIRED,
      message: errors.ORGANIZATION_ACCESS_RESTRICTED,
    });
    expect(mockRepositories.organizationInvite.create).not.toHaveBeenCalled();
    expect(sendInviteEmail).not.toHaveBeenCalled();
  });
});

describe("OrganizationRosterService.resend", () => {
  it.each([
    ["belongs to another organization", { ...baseInvite, organizationId: "t_other" }],
    ["was already accepted", { ...baseInvite, acceptedAt: new Date() }],
  ])("throws 404 when the invite %s", async (_case, invite) => {
    mockRepositories.organizationInvite.findById.mockResolvedValueOnce(invite);

    const { service, sendInviteEmail } = makeDeps();
    await expect(service.resend("t_1", "ti_1")).rejects.toMatchObject({
      status: httpStatus.NOT_FOUND,
      message: errors.NOT_FOUND,
    });
    expect(mockRepositories.organizationInvite.claimResend).not.toHaveBeenCalled();
    expect(sendInviteEmail).not.toHaveBeenCalled();
  });
});

describe("OrganizationRosterService when the invite email fails", () => {
  const sendFailure = new Error("Resend send failed (503)");

  function expectEmailFailed(sent: Promise<unknown>): Promise<void> {
    return expect(sent).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.INVITE_EMAIL_FAILED,
    });
  }

  function expectCauseReported(): void {
    expect(mockReportError).toHaveBeenCalledWith(sendFailure, {
      extra: { phase: "send_organization_invite", organizationId: "t_1", inviteId: "ti_1" },
    });
  }

  it("deletes the invite it just created, so no un-emailed invite stays pending", async () => {
    mockRepositories.user.findByEmail.mockResolvedValueOnce(null);
    mockRepositories.organizationInvite.findPendingByOrganizationAndEmail.mockResolvedValueOnce(
      null,
    );
    mockRepositories.organizationInvite.create.mockResolvedValueOnce(baseInvite);
    mockRepositories.organizationInvite.findByIdWithInviterAndOrganization.mockResolvedValueOnce(
      inviteWithInviterAndOrganization,
    );
    const { service, sendInviteEmail } = makeDeps();
    vi.mocked(sendInviteEmail).mockRejectedValueOnce(sendFailure);

    await expectEmailFailed(service.invite("t_1", "u_owner", "invitee@example.com", "member"));

    expect(mockRepositories.organizationInvite.deleteUnsent).toHaveBeenCalledWith("ti_1", NOW);
    expect(mockRepositories.organizationInvite.restoreUnsent).not.toHaveBeenCalled();
    expectCauseReported();
  });

  it("puts back the role, expiry and send time of the pending invite it refreshed", async () => {
    mockRepositories.user.findByEmail.mockResolvedValueOnce(null);
    mockRepositories.organizationInvite.findPendingByOrganizationAndEmail.mockResolvedValueOnce(
      baseInvite,
    );
    mockRepositories.organizationInvite.update.mockResolvedValueOnce({
      ...baseInvite,
      role: "admin",
    });
    mockRepositories.organizationInvite.findByIdWithInviterAndOrganization.mockResolvedValueOnce({
      ...inviteWithInviterAndOrganization,
      role: "admin",
    });
    const { service, sendInviteEmail } = makeDeps();
    vi.mocked(sendInviteEmail).mockRejectedValueOnce(sendFailure);

    await expectEmailFailed(service.invite("t_1", "u_owner", "invitee@example.com", "admin"));

    expect(mockRepositories.organizationInvite.restoreUnsent).toHaveBeenCalledWith("ti_1", NOW, {
      role: "member",
      expiresAt: baseInvite.expiresAt,
      lastSentAt: baseInvite.lastSentAt,
    });
    expect(mockRepositories.organizationInvite.deleteUnsent).not.toHaveBeenCalled();
    expectCauseReported();
  });

  it("puts back the expiry and send time of a resent invite, so the resend isn't throttled", async () => {
    mockRepositories.organizationInvite.findById.mockResolvedValueOnce(baseInvite);
    mockRepositories.organizationInvite.findByIdWithInviterAndOrganization.mockResolvedValueOnce(
      inviteWithInviterAndOrganization,
    );
    const { service, sendInviteEmail } = makeDeps();
    vi.mocked(sendInviteEmail).mockRejectedValueOnce(sendFailure);

    await expectEmailFailed(service.resend("t_1", "ti_1"));

    expect(mockRepositories.organizationInvite.restoreUnsent).toHaveBeenCalledWith("ti_1", NOW, {
      expiresAt: baseInvite.expiresAt,
      lastSentAt: baseInvite.lastSentAt,
    });
    expect(mockRepositories.organizationInvite.deleteUnsent).not.toHaveBeenCalled();
    expectCauseReported();
  });
});

describe("OrganizationRosterService.revoke", () => {
  it.each([
    ["does not exist", null],
    ["belongs to another organization", { ...baseInvite, organizationId: "t_other" }],
  ])("throws 404 when the invite %s", async (_case, invite) => {
    mockRepositories.organizationInvite.findById.mockResolvedValueOnce(invite);

    const { service } = makeDeps();
    await expect(service.revoke("t_1", "ti_1")).rejects.toMatchObject({
      status: httpStatus.NOT_FOUND,
      message: errors.NOT_FOUND,
    });
    expect(mockRepositories.organizationInvite.deleteById).not.toHaveBeenCalled();
  });
});

describe("OrganizationRosterService.accept", () => {
  it("creates the membership, marks the invite accepted and repoints the last organization", async () => {
    mockRepositories.organizationInvite.findByToken.mockResolvedValueOnce({
      ...invitePreview,
      expiresAt: new Date("2026-04-20T00:00:00.000Z"),
    });
    mockRepositories.organization.findById.mockResolvedValueOnce({ id: "t_1", slug: "alpha" });
    mockRepositories.organizationMember.findByOrganizationAndUser.mockResolvedValueOnce(null);
    mockRepositories.organizationInvite.update.mockResolvedValueOnce(baseInvite);
    mockRepositories.user.updateLastOrganization.mockResolvedValueOnce({ id: "u_2" });

    const { service } = makeDeps();
    const result = await service.accept("tok_1", "u_2", "Invitee@Example.com");

    expect(mockRepositories.organizationMember.createWithinLimit).toHaveBeenCalledWith(
      { id: expect.any(String), organizationId: "t_1", userId: "u_2", role: "member" },
      null,
      mockTx,
    );
    expect(mockRepositories.organizationInvite.update).toHaveBeenCalledWith(
      "ti_1",
      { acceptedAt: expect.any(Date) },
      mockTx,
    );
    expect(mockRepositories.user.updateLastOrganization).toHaveBeenCalledWith("u_2", "t_1", mockTx);
    expect(result).toEqual({ organizationId: "t_1", organizationSlug: "alpha" });
  });

  it("creates an admin membership for an admin invite", async () => {
    mockRepositories.organizationInvite.findByToken.mockResolvedValueOnce({
      ...invitePreview,
      role: "admin",
      expiresAt: new Date("2026-04-20T00:00:00.000Z"),
    });
    mockRepositories.organization.findById.mockResolvedValueOnce({ id: "t_1", slug: "alpha" });
    mockRepositories.organizationMember.findByOrganizationAndUser.mockResolvedValueOnce(null);
    mockRepositories.organizationInvite.update.mockResolvedValueOnce(baseInvite);
    mockRepositories.user.updateLastOrganization.mockResolvedValueOnce({ id: "u_2" });

    const { service } = makeDeps();
    await service.accept("tok_1", "u_2", "invitee@example.com");

    expect(mockRepositories.organizationMember.createWithinLimit).toHaveBeenCalledWith(
      { id: expect.any(String), organizationId: "t_1", userId: "u_2", role: "admin" },
      null,
      mockTx,
    );
  });

  it("throws 404 when the token does not resolve", async () => {
    mockRepositories.organizationInvite.findByToken.mockResolvedValueOnce(null);

    const { service } = makeDeps();
    await expect(service.accept("tok_x", "u_2", "invitee@example.com")).rejects.toMatchObject({
      status: httpStatus.NOT_FOUND,
      message: errors.NOT_FOUND,
    });
  });

  it("throws 404 when the organization no longer exists", async () => {
    mockRepositories.organizationInvite.findByToken.mockResolvedValueOnce(invitePreview);
    mockRepositories.organization.findById.mockResolvedValueOnce(null);

    const { service } = makeDeps();
    await expect(service.accept("tok_1", "u_2", "invitee@example.com")).rejects.toMatchObject({
      status: httpStatus.NOT_FOUND,
      message: errors.NOT_FOUND,
    });
  });

  it("is an idempotent no-op success when the user is already a member", async () => {
    mockRepositories.organizationInvite.findByToken.mockResolvedValueOnce(invitePreview);
    mockRepositories.organization.findById.mockResolvedValueOnce({ id: "t_1", slug: "alpha" });
    mockRepositories.organizationMember.findByOrganizationAndUser.mockResolvedValueOnce({
      id: "tm_existing",
    });
    mockRepositories.organizationInvite.update.mockResolvedValueOnce(baseInvite);

    const { service } = makeDeps();
    const result = await service.accept("tok_1", "u_2", "invitee@example.com");

    expect(mockRepositories.organizationMember.createWithinLimit).not.toHaveBeenCalled();
    expect(mockRepositories.organizationInvite.update).toHaveBeenCalledWith(
      "ti_1",
      { acceptedAt: expect.any(Date) },
      mockTx,
    );
    expect(result).toEqual({ organizationId: "t_1", organizationSlug: "alpha" });
  });

  it("does not re-mark an already-accepted invite when the member re-clicks", async () => {
    mockRepositories.organizationInvite.findByToken.mockResolvedValueOnce({
      ...invitePreview,
      acceptedAt: new Date("2026-04-05T00:00:00.000Z"),
    });
    mockRepositories.organization.findById.mockResolvedValueOnce({ id: "t_1", slug: "alpha" });
    mockRepositories.organizationMember.findByOrganizationAndUser.mockResolvedValueOnce({
      id: "tm_existing",
    });

    const { service } = makeDeps();
    const result = await service.accept("tok_1", "u_2", "invitee@example.com");

    expect(mockRepositories.organizationInvite.update).not.toHaveBeenCalled();
    expect(result).toEqual({ organizationId: "t_1", organizationSlug: "alpha" });
  });

  it("throws 409 when the invite was already accepted and the user is not a member", async () => {
    mockRepositories.organizationInvite.findByToken.mockResolvedValueOnce({
      ...invitePreview,
      acceptedAt: new Date("2026-04-05T00:00:00.000Z"),
    });
    mockRepositories.organization.findById.mockResolvedValueOnce({ id: "t_1", slug: "alpha" });
    mockRepositories.organizationMember.findByOrganizationAndUser.mockResolvedValueOnce(null);

    const { service } = makeDeps();
    await expect(service.accept("tok_1", "u_2", "invitee@example.com")).rejects.toMatchObject({
      status: httpStatus.CONFLICT,
      message: errors.INVITE_ALREADY_ACCEPTED,
    });
  });

  it("refuses to add a member with 402 while the organization has no live subscription", async () => {
    mockRepositories.organizationInvite.findByToken.mockResolvedValueOnce({
      ...invitePreview,
      expiresAt: new Date("2026-04-20T00:00:00.000Z"),
    });
    mockRepositories.organization.findById.mockResolvedValueOnce({ id: "t_1", slug: "alpha" });
    mockRepositories.organizationMember.findByOrganizationAndUser.mockResolvedValueOnce(null);
    mockRepositories.organizationSubscription.findByOrganizationId.mockResolvedValueOnce({
      status: "paused",
    });

    const { service } = makeDeps();
    await expect(service.accept("tok_1", "u_2", "invitee@example.com")).rejects.toMatchObject({
      status: httpStatus.PAYMENT_REQUIRED,
      message: errors.ORGANIZATION_ACCESS_RESTRICTED,
    });
    expect(mockRepositories.organizationMember.createWithinLimit).not.toHaveBeenCalled();
  });
});

describe("OrganizationRosterService member changes", () => {
  type Roster = ReturnType<typeof makeDeps>["service"];

  it.each([
    ["changeMemberRole", (roster: Roster) => roster.changeMemberRole("t_1", "u_x", "admin")],
    ["removeMember", (roster: Roster) => roster.removeMember("t_1", "u_x", "u_owner")],
    ["leave", (roster: Roster) => roster.leave("t_1", "u_x")],
  ])("%s throws 404 when the target is not a member", async (_method, change) => {
    mockRepositories.organizationMember.findByOrganizationAndUser.mockResolvedValueOnce(null);

    const { service } = makeDeps();
    await expect(change(service)).rejects.toMatchObject({
      status: httpStatus.NOT_FOUND,
      message: errors.NOT_FOUND,
    });
    expect(mockRepositories.organizationMember.updateRole).not.toHaveBeenCalled();
    expect(mockRepositories.organizationMember.deleteByOrganizationAndUser).not.toHaveBeenCalled();
  });
});

describe("OrganizationRosterService.removeMember", () => {
  it("removes a non-owner member and repoints their last organization when it pointed here", async () => {
    mockRepositories.organizationMember.findByOrganizationAndUser.mockResolvedValueOnce({
      role: "member",
    });
    mockRepositories.user.findById.mockResolvedValueOnce({ id: "u_2", lastOrganizationId: "t_1" });
    mockRepositories.organization.listForUser.mockResolvedValueOnce([{ id: "t_2" }]);

    const { service } = makeDeps();
    await service.removeMember("t_1", "u_2", "u_owner");

    expect(mockRepositories.organizationMember.deleteByOrganizationAndUser).toHaveBeenCalledWith(
      "t_1",
      "u_2",
      mockTx,
    );
    expect(mockRepositories.user.updateLastOrganization).toHaveBeenCalledWith("u_2", "t_2", mockTx);
  });

  it("leaves last organization untouched when the removed member's last organization was elsewhere", async () => {
    mockRepositories.organizationMember.findByOrganizationAndUser.mockResolvedValueOnce({
      role: "member",
    });
    mockRepositories.user.findById.mockResolvedValueOnce({
      id: "u_2",
      lastOrganizationId: "t_other",
    });

    const { service } = makeDeps();
    await service.removeMember("t_1", "u_2", "u_owner");

    expect(mockRepositories.organizationMember.deleteByOrganizationAndUser).toHaveBeenCalledTimes(
      1,
    );
    expect(mockRepositories.user.updateLastOrganization).not.toHaveBeenCalled();
  });

  it("refuses removing the organization's owner and removes no one", async () => {
    mockRepositories.organizationMember.findByOrganizationAndUser.mockResolvedValueOnce({
      role: "owner",
    });

    const { service } = makeDeps();
    await expect(service.removeMember("t_1", "u_owner", "u_admin")).rejects.toMatchObject({
      status: httpStatus.FORBIDDEN,
      message: errors.OWNER_IMMUTABLE,
    });

    expect(mockRepositories.organizationMember.deleteByOrganizationAndUser).not.toHaveBeenCalled();
  });
});

describe("OrganizationRosterService.leave", () => {
  it("skips repointing when the user record is missing", async () => {
    mockRepositories.organizationMember.findByOrganizationAndUser.mockResolvedValueOnce({
      role: "member",
    });
    mockRepositories.user.findById.mockResolvedValueOnce(null);

    const { service } = makeDeps();
    await service.leave("t_1", "u_2");

    expect(mockRepositories.user.updateLastOrganization).not.toHaveBeenCalled();
  });

  it("refuses the owner's leave and removes no one", async () => {
    mockRepositories.organizationMember.findByOrganizationAndUser.mockResolvedValueOnce({
      role: "owner",
    });

    const { service } = makeDeps();
    await expect(service.leave("t_1", "u_owner")).rejects.toMatchObject({
      status: httpStatus.FORBIDDEN,
      message: errors.OWNER_IMMUTABLE,
    });

    expect(mockRepositories.organizationMember.deleteByOrganizationAndUser).not.toHaveBeenCalled();
  });
});
