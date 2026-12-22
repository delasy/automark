import { e2e, errors, httpStatus, time } from "@automark/shared/constants";
import {
  INVITE_RESEND_THROTTLE_MS,
  InviteTokenResponseSchema,
  type AcceptInviteResponse,
  type ErrorResponse,
  type SuccessResponse,
  type TeamInvitePreviewResponse,
  type TeamInviteResponse,
  type TeamRosterResponse,
} from "@automark/shared/dtos";
import type { ChangeMemberRoleBody, InviteMemberBody } from "@automark/shared/validators";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetSession } = vi.hoisted(() => ({
  mockGetSession: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("../../src/lib/auth.js", () => ({
  auth: {
    api: { getSession: async () => ({ headers: new Headers(), response: await mockGetSession() }) },
    handler: vi.fn(),
  },
}));

const { app } = await import("../../src/app.js");
const { prisma } = await import("@automark/db");

const ownerEmail = `inv-owner-${randomUUID()}@example.com`;
const adminEmail = `inv-admin-${randomUUID()}@example.com`;
const memberEmail = `inv-member-${randomUUID()}@example.com`;
const inviteeEmail = `inv-invitee-${randomUUID()}@example.com`;
const slugPrefix = `i${randomUUID().slice(0, 6)}`;

let ownerId: string;
let adminId: string;
let memberId: string;
let inviteeId: string;
let teamId: string;

function authedSession(id: string, email: string) {
  return {
    user: {
      id,
      email,
      name: "Invite Integration",
      emailVerified: true,
      createdAt: new Date("2026-04-01T00:00:00.000Z"),
      updatedAt: new Date("2026-04-01T00:00:00.000Z"),
      image: null,
    },
    session: {
      id: "s_1",
      userId: id,
      expiresAt: new Date("2099-01-01T00:00:00.000Z"),
    },
  };
}

beforeAll(async () => {
  const owner = await prisma.user.create({
    data: { id: randomUUID(), email: ownerEmail, name: "Owner", emailVerified: true },
  });
  ownerId = owner.id;

  const admin = await prisma.user.create({
    data: { id: randomUUID(), email: adminEmail, name: "Admin", emailVerified: true },
  });
  adminId = admin.id;

  const member = await prisma.user.create({
    data: { id: randomUUID(), email: memberEmail, name: "Member", emailVerified: true },
  });
  memberId = member.id;

  const invitee = await prisma.user.create({
    data: { id: randomUUID(), email: inviteeEmail, name: "Invitee", emailVerified: true },
  });
  inviteeId = invitee.id;

  const team = await prisma.team.create({
    data: {
      name: "Invite Team",
      slug: `${slugPrefix}-team`,
      members: {
        create: [
          { userId: ownerId, role: "owner" },
          { userId: adminId, role: "admin" },
          { userId: memberId, role: "member" },
        ],
      },
    },
  });
  teamId = team.id;

  await prisma.teamSubscription.create({
    data: {
      teamId,
      plan: "business",
      paddleSubscriptionId: `sub-${randomUUID()}`,
      status: "active",
      currentPeriodStart: new Date("2026-04-01T00:00:00.000Z"),
      currentPeriodEnd: new Date("2026-05-01T00:00:00.000Z"),
    },
  });
});

afterAll(async () => {
  const userIds = [ownerId, adminId, memberId, inviteeId];
  await prisma.teamSubscription.deleteMany({ where: { teamId } });
  await prisma.teamInvite.deleteMany({ where: { teamId } });
  await prisma.teamMember.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.team.deleteMany({ where: { id: teamId } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

beforeEach(async () => {
  mockGetSession.mockReset();
  await prisma.teamInvite.deleteMany({ where: { teamId } });
});

describe("GET /api/teams/:teamId/members (integration)", () => {
  it("returns active members and pending invites for any team member", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await prisma.teamInvite.create({
      data: {
        teamId,
        email: inviteeEmail,
        role: "member",
        token: `tok-${randomUUID()}`,
        invitedById: ownerId,
        expiresAt: new Date(Date.now() + time.ONE_WEEK),
      },
    });

    const res = await app.request(`/api/teams/${teamId}/members`);
    expect(res.status).toBe(httpStatus.OK);

    const json = (await res.json()) as TeamRosterResponse;
    expect(json.success).toBe(true);
    expect(json.data.members.map((m) => m.role).sort()).toEqual(["admin", "member", "owner"]);
    expect(json.data.invites).toHaveLength(1);
    expect(json.data.invites[0]?.email).toBe(inviteeEmail);
    expect(JSON.stringify(json)).not.toContain("tok-");
  });

  it("lets a plain member view the roster", async () => {
    mockGetSession.mockResolvedValue(authedSession(memberId, memberEmail));

    const res = await app.request(`/api/teams/${teamId}/members`);
    expect(res.status).toBe(httpStatus.OK);
  });

  it("returns 404 NOT_FOUND when the caller is not a member", async () => {
    mockGetSession.mockResolvedValue(authedSession(inviteeId, inviteeEmail));

    const res = await app.request(`/api/teams/${teamId}/members`);
    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.NOT_FOUND);
  });
});

describe("POST /api/teams/:teamId/invites (integration)", () => {
  it("creates a pending invite for an admin caller", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));

    const body: InviteMemberBody = { email: inviteeEmail, role: "member" };
    const res = await app.request(`/api/teams/${teamId}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(res.status).toBe(httpStatus.CREATED);
    const json = (await res.json()) as TeamInviteResponse;
    expect(json.data.email).toBe(inviteeEmail);
    expect(json.data.role).toBe("member");

    const row = await prisma.teamInvite.findFirst({ where: { teamId, email: inviteeEmail } });
    expect(row).not.toBeNull();
    expect(row?.acceptedAt).toBeNull();
  });

  it("returns the new invite cooling down until one throttle window after it was sent", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));

    const body: InviteMemberBody = { email: inviteeEmail, role: "member" };
    const res = await app.request(`/api/teams/${teamId}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    const json = (await res.json()) as TeamInviteResponse;
    const row = await prisma.teamInvite.findUniqueOrThrow({ where: { id: json.data.id } });
    expect(json.data.resendableAt).toBe(
      new Date(row.lastSentAt.getTime() + INVITE_RESEND_THROTTLE_MS).toISOString(),
    );
    expect(json.data.canResend).toBe(false);
  });

  it("normalizes the invite email to lowercase", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/teams/${teamId}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: inviteeEmail.toUpperCase(), role: "admin" }),
    });

    expect(res.status).toBe(httpStatus.CREATED);
    const json = (await res.json()) as TeamInviteResponse;
    expect(json.data.email).toBe(inviteeEmail);
  });

  it("refreshes the existing pending invite instead of creating a duplicate", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const first = await app.request(`/api/teams/${teamId}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: inviteeEmail, role: "member" }),
    });
    expect(first.status).toBe(httpStatus.CREATED);
    const firstId = ((await first.json()) as TeamInviteResponse).data.id;

    const second = await app.request(`/api/teams/${teamId}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: inviteeEmail, role: "admin" }),
    });
    expect(second.status).toBe(httpStatus.CREATED);
    const secondId = ((await second.json()) as TeamInviteResponse).data.id;

    expect(secondId).toBe(firstId);
    const rows = await prisma.teamInvite.findMany({ where: { teamId, email: inviteeEmail } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.role).toBe("admin");
  });

  it("returns 409 MEMBER_ALREADY_EXISTS when the email is already an active member", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/teams/${teamId}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: memberEmail, role: "member" }),
    });

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.MEMBER_ALREADY_EXISTS);
  });

  it("returns 403 FORBIDDEN when a plain member tries to invite", async () => {
    mockGetSession.mockResolvedValue(authedSession(memberId, memberEmail));

    const res = await app.request(`/api/teams/${teamId}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: inviteeEmail, role: "member" }),
    });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.FORBIDDEN);
  });

  it("returns 400 when the role is owner", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/teams/${teamId}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: inviteeEmail, role: "owner" }),
    });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
  });
});

describe("POST /api/teams/:teamId/invites at the plan's member cap (integration)", () => {
  async function invite(capTeamId: string, email: string): Promise<Response> {
    const body: InviteMemberBody = { email, role: "member" };

    return app.request(`/api/teams/${capTeamId}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async function withCapTeam(
    run: (capTeamId: string) => Promise<void>,
    plan: "solo" | "team" | "enterprise" = "team",
  ): Promise<void> {
    const capTeam = await prisma.team.create({
      data: {
        name: "Invite Cap Team",
        slug: `${slugPrefix}-cap-${randomUUID().slice(0, 6)}`,
        subscription: {
          create: { plan, paddleSubscriptionId: `sub-${randomUUID()}`, status: "active" },
        },
        members: { create: [{ userId: ownerId, role: "owner" }] },
      },
    });

    try {
      await run(capTeam.id);
    } finally {
      await prisma.teamInvite.deleteMany({ where: { teamId: capTeam.id } });
      await prisma.teamMember.deleteMany({ where: { teamId: capTeam.id } });
      await prisma.team.deleteMany({ where: { id: capTeam.id } });
    }
  }

  async function seedInvites(capTeamId: string, count: number, expiresAt: Date): Promise<void> {
    await prisma.teamInvite.createMany({
      data: Array.from({ length: count }, () => ({
        teamId: capTeamId,
        email: `inv-cap-${randomUUID()}@example.com`,
        role: "member" as const,
        token: `tok-${randomUUID()}`,
        invitedById: ownerId,
        expiresAt,
      })),
    });
  }

  it("counts open invites toward the cap and refuses the one that would pass it", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    await withCapTeam(async (capTeamId) => {
      await seedInvites(capTeamId, 3, new Date(Date.now() + time.ONE_WEEK));
      await seedInvites(capTeamId, 2, new Date(Date.now() - 1000));

      const fourth = await invite(capTeamId, `inv-cap-${randomUUID()}@example.com`);
      expect(fourth.status).toBe(httpStatus.CREATED);

      const refusedEmail = `inv-cap-${randomUUID()}@example.com`;
      const refused = await invite(capTeamId, refusedEmail);

      expect(refused.status).toBe(httpStatus.CONFLICT);
      expect(await refused.json()).toEqual({
        success: false,
        message: errors.PLAN_LIMIT_REACHED,
        plan: "team",
      });
      expect(
        await prisma.teamInvite.findFirst({ where: { teamId: capTeamId, email: refusedEmail } }),
      ).toBeNull();
    });
  });

  it("still refreshes an open invite when the team is at its cap", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    await withCapTeam(async (capTeamId) => {
      await seedInvites(capTeamId, 3, new Date(Date.now() + time.ONE_WEEK));
      const pendingEmail = `inv-cap-${randomUUID()}@example.com`;
      expect((await invite(capTeamId, pendingEmail)).status).toBe(httpStatus.CREATED);

      const refreshed = await invite(capTeamId, pendingEmail);

      expect(refreshed.status).toBe(httpStatus.CREATED);
    });
  });

  it("never refuses an Enterprise team, whatever its members and open invites", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    await withCapTeam(async (capTeamId) => {
      await seedInvites(capTeamId, 8, new Date(Date.now() + time.ONE_WEEK));
      await seedInvites(capTeamId, 8, new Date(Date.now() + time.ONE_WEEK));

      const res = await invite(capTeamId, `inv-cap-${randomUUID()}@example.com`);

      expect(res.status).toBe(httpStatus.CREATED);
    }, "enterprise");
  });

  it("refuses a Solo team's first invite", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    await withCapTeam(async (capTeamId) => {
      const res = await invite(capTeamId, `inv-cap-${randomUUID()}@example.com`);

      expect(res.status).toBe(httpStatus.CONFLICT);
      expect(await res.json()).toEqual({
        success: false,
        message: errors.PLAN_LIMIT_REACHED,
        plan: "solo",
      });
    }, "solo");
  });
});

describe("POST /api/teams/:teamId/invites/:inviteId/resend (integration)", () => {
  it("returns 429 TOO_MANY_REQUESTS when resent within the 60s throttle", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    const invite = await prisma.teamInvite.create({
      data: {
        teamId,
        email: inviteeEmail,
        role: "member",
        token: `tok-${randomUUID()}`,
        invitedById: ownerId,
        lastSentAt: new Date(),
        expiresAt: new Date(Date.now() + time.ONE_WEEK),
      },
    });

    const res = await app.request(`/api/teams/${teamId}/invites/${invite.id}/resend`, {
      method: "POST",
    });

    expect(res.status).toBe(httpStatus.TOO_MANY_REQUESTS);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.TOO_MANY_REQUESTS);
  });

  it("resends and refreshes expiry once the throttle has elapsed", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    const oldExpiry = new Date(Date.now() + time.ONE_HOUR);
    const invite = await prisma.teamInvite.create({
      data: {
        teamId,
        email: inviteeEmail,
        role: "member",
        token: `tok-${randomUUID()}`,
        invitedById: ownerId,
        lastSentAt: new Date(Date.now() - time.FIVE_MINUTES),
        expiresAt: oldExpiry,
      },
    });

    const res = await app.request(`/api/teams/${teamId}/invites/${invite.id}/resend`, {
      method: "POST",
    });

    expect(res.status).toBe(httpStatus.OK);
    const row = await prisma.teamInvite.findUnique({ where: { id: invite.id } });
    expect(row?.expiresAt.getTime()).toBeGreaterThan(oldExpiry.getTime());
  });

  it("restarts the cooldown, dating the next resend one throttle window after this send", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    const invite = await prisma.teamInvite.create({
      data: {
        teamId,
        email: inviteeEmail,
        role: "member",
        token: `tok-${randomUUID()}`,
        invitedById: ownerId,
        lastSentAt: new Date("2026-04-01T00:00:00.000Z"),
        expiresAt: new Date(Date.now() + time.ONE_WEEK),
      },
    });

    const res = await app.request(`/api/teams/${teamId}/invites/${invite.id}/resend`, {
      method: "POST",
    });

    const json = (await res.json()) as TeamInviteResponse;
    const row = await prisma.teamInvite.findUniqueOrThrow({ where: { id: invite.id } });
    expect(row.lastSentAt.getTime()).toBeGreaterThan(invite.lastSentAt.getTime());
    expect(json.data.resendableAt).toBe(
      new Date(row.lastSentAt.getTime() + INVITE_RESEND_THROTTLE_MS).toISOString(),
    );
    expect(json.data.canResend).toBe(false);
  });

  it("returns 404 NOT_FOUND for an invite that does not belong to the team", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/teams/${teamId}/invites/${randomUUID()}/resend`, {
      method: "POST",
    });

    expect(res.status).toBe(httpStatus.NOT_FOUND);
  });
});

describe("DELETE /api/teams/:teamId/invites/:inviteId (integration)", () => {
  it("revokes a pending invite for an admin caller", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));
    const invite = await prisma.teamInvite.create({
      data: {
        teamId,
        email: inviteeEmail,
        role: "member",
        token: `tok-${randomUUID()}`,
        invitedById: ownerId,
        expiresAt: new Date(Date.now() + time.ONE_WEEK),
      },
    });

    const res = await app.request(`/api/teams/${teamId}/invites/${invite.id}`, {
      method: "DELETE",
    });

    expect(res.status).toBe(httpStatus.OK);
    expect((await res.json()) as SuccessResponse).toEqual({ success: true });
    expect(await prisma.teamInvite.findUnique({ where: { id: invite.id } })).toBeNull();
  });

  it("returns 403 FORBIDDEN when a plain member tries to revoke", async () => {
    mockGetSession.mockResolvedValue(authedSession(memberId, memberEmail));
    const invite = await prisma.teamInvite.create({
      data: {
        teamId,
        email: inviteeEmail,
        role: "member",
        token: `tok-${randomUUID()}`,
        invitedById: ownerId,
        expiresAt: new Date(Date.now() + time.ONE_WEEK),
      },
    });

    const res = await app.request(`/api/teams/${teamId}/invites/${invite.id}`, {
      method: "DELETE",
    });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
  });
});

describe("GET /api/invites/:token (integration)", () => {
  it("returns the public preview without leaking the token", async () => {
    mockGetSession.mockResolvedValueOnce(null);
    const token = `tok-${randomUUID()}`;
    await prisma.teamInvite.create({
      data: {
        teamId,
        email: inviteeEmail,
        role: "admin",
        token,
        invitedById: ownerId,
        expiresAt: new Date(Date.now() + time.ONE_WEEK),
      },
    });

    const res = await app.request(`/api/invites/${token}`);
    expect(res.status).toBe(httpStatus.OK);

    const json = (await res.json()) as TeamInvitePreviewResponse;
    expect(json.data).toMatchObject({
      teamName: "Invite Team",
      role: "admin",
      email: inviteeEmail,
      expired: false,
      alreadyAccepted: false,
    });
    expect(JSON.stringify(json)).not.toContain(token);
  });

  it("returns 404 NOT_FOUND for an unknown token", async () => {
    mockGetSession.mockResolvedValueOnce(null);

    const res = await app.request(`/api/invites/${randomUUID()}`);
    expect(res.status).toBe(httpStatus.NOT_FOUND);
  });
});

describe("GET /api/e2e/invites/:inviteId/token (integration)", () => {
  const FIXTURE_HEADERS = { [e2e.TEAM_FIXTURE_ACCESS_HEADER]: e2e.TEAM_FIXTURE_ACCESS_VALUE };

  async function createInvite(
    acceptedAt: Date | null = null,
  ): Promise<{ id: string; token: string }> {
    return prisma.teamInvite.create({
      data: {
        teamId,
        email: inviteeEmail,
        role: "member",
        token: `tok-${randomUUID()}`,
        invitedById: ownerId,
        expiresAt: new Date(Date.now() + time.ONE_WEEK),
        acceptedAt,
      },
      select: { id: true, token: true },
    });
  }

  function getToken(inviteId: string, headers: Record<string, string> = FIXTURE_HEADERS) {
    return app.request(`/api/e2e/invites/${inviteId}/token`, { headers });
  }

  it("hands the member who sent a pending invite its token", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    const invite = await createInvite();

    const res = await getToken(invite.id);

    expect(res.status).toBe(httpStatus.OK);
    expect(InviteTokenResponseSchema.parse(await res.json())).toEqual({
      success: true,
      data: { token: invite.token },
    });
  });

  it("returns 404 NOT_FOUND to a teammate who didn't send the invite", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));
    const invite = await createInvite();

    const res = await getToken(invite.id);

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.NOT_FOUND);
  });
});

describe("POST /api/invites/:token/accept (integration)", () => {
  it("joins the team when the logged-in email matches the invite", async () => {
    mockGetSession.mockResolvedValue(authedSession(inviteeId, inviteeEmail));
    const token = `tok-${randomUUID()}`;
    await prisma.teamInvite.create({
      data: {
        teamId,
        email: inviteeEmail,
        role: "member",
        token,
        invitedById: ownerId,
        expiresAt: new Date(Date.now() + time.ONE_WEEK),
      },
    });

    const res = await app.request(`/api/invites/${token}/accept`, { method: "POST" });
    expect(res.status).toBe(httpStatus.OK);

    const json = (await res.json()) as AcceptInviteResponse;
    expect(json.data.teamId).toBe(teamId);

    const membership = await prisma.teamMember.findUnique({
      where: { teamId_userId: { teamId, userId: inviteeId } },
    });
    expect(membership?.role).toBe("member");

    await prisma.teamMember.delete({
      where: { teamId_userId: { teamId, userId: inviteeId } },
    });
  });

  it("returns 403 INVITE_EMAIL_MISMATCH when logged in as a different address", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    const token = `tok-${randomUUID()}`;
    await prisma.teamInvite.create({
      data: {
        teamId,
        email: inviteeEmail,
        role: "member",
        token,
        invitedById: ownerId,
        expiresAt: new Date(Date.now() + time.ONE_WEEK),
      },
    });

    const res = await app.request(`/api/invites/${token}/accept`, { method: "POST" });
    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.INVITE_EMAIL_MISMATCH);
  });

  it("returns 410 INVITE_EXPIRED for an expired invite", async () => {
    mockGetSession.mockResolvedValue(authedSession(inviteeId, inviteeEmail));
    const token = `tok-${randomUUID()}`;
    await prisma.teamInvite.create({
      data: {
        teamId,
        email: inviteeEmail,
        role: "member",
        token,
        invitedById: ownerId,
        expiresAt: new Date(Date.now() - 1000),
      },
    });

    const res = await app.request(`/api/invites/${token}/accept`, { method: "POST" });
    expect(res.status).toBe(httpStatus.GONE);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.INVITE_EXPIRED);
  });

  it("returns 409 NO_FREE_SEAT and keeps the invite pending when the plan's member cap is full", async () => {
    mockGetSession.mockResolvedValue(authedSession(inviteeId, inviteeEmail));
    await prisma.teamSubscription.update({ where: { teamId }, data: { plan: "solo" } });
    const token = `tok-${randomUUID()}`;
    await prisma.teamInvite.create({
      data: {
        teamId,
        email: inviteeEmail,
        role: "member",
        token,
        invitedById: ownerId,
        expiresAt: new Date(Date.now() + time.ONE_WEEK),
      },
    });

    try {
      const res = await app.request(`/api/invites/${token}/accept`, { method: "POST" });

      expect(res.status).toBe(httpStatus.CONFLICT);
      expect(((await res.json()) as ErrorResponse).message).toBe(errors.NO_FREE_SEAT);

      const membership = await prisma.teamMember.findUnique({
        where: { teamId_userId: { teamId, userId: inviteeId } },
      });
      expect(membership).toBeNull();

      const invite = await prisma.teamInvite.findUnique({ where: { token } });
      expect(invite?.acceptedAt).toBeNull();
    } finally {
      await prisma.teamSubscription.update({ where: { teamId }, data: { plan: "business" } });
    }
  });
});

describe("PATCH /api/teams/:teamId/members/:userId (integration)", () => {
  it("changes a member role for an admin caller", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));

    const body: ChangeMemberRoleBody = { role: "admin" };
    const res = await app.request(`/api/teams/${teamId}/members/${memberId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(res.status).toBe(httpStatus.OK);
    const row = await prisma.teamMember.findUnique({
      where: { teamId_userId: { teamId, userId: memberId } },
    });
    expect(row?.role).toBe("admin");

    await prisma.teamMember.update({
      where: { teamId_userId: { teamId, userId: memberId } },
      data: { role: "member" },
    });
  });

  it("returns 403 OWNER_IMMUTABLE when targeting the owner", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));

    const res = await app.request(`/api/teams/${teamId}/members/${ownerId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "member" }),
    });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.OWNER_IMMUTABLE);
  });

  it("returns 403 FORBIDDEN when a plain member tries to change a role", async () => {
    mockGetSession.mockResolvedValue(authedSession(memberId, memberEmail));

    const res = await app.request(`/api/teams/${teamId}/members/${adminId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "member" }),
    });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.FORBIDDEN);
  });
});

describe("DELETE /api/teams/:teamId/members/:userId (integration)", () => {
  it("returns 403 OWNER_IMMUTABLE when removing the owner", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));

    const res = await app.request(`/api/teams/${teamId}/members/${ownerId}`, { method: "DELETE" });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.OWNER_IMMUTABLE);
  });

  it("returns 403 SELF_REMOVAL_FORBIDDEN when removing yourself", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));

    const res = await app.request(`/api/teams/${teamId}/members/${adminId}`, { method: "DELETE" });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.SELF_REMOVAL_FORBIDDEN);
  });

  it("removes a member for an admin caller", async () => {
    const tempEmail = `inv-temp-${randomUUID()}@example.com`;
    const temp = await prisma.user.create({
      data: { id: randomUUID(), email: tempEmail, name: "Temp", emailVerified: true },
    });
    await prisma.teamMember.create({ data: { teamId, userId: temp.id, role: "member" } });

    try {
      mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));

      const res = await app.request(`/api/teams/${teamId}/members/${temp.id}`, {
        method: "DELETE",
      });

      expect(res.status).toBe(httpStatus.OK);
      const row = await prisma.teamMember.findUnique({
        where: { teamId_userId: { teamId, userId: temp.id } },
      });
      expect(row).toBeNull();
    } finally {
      await prisma.teamMember.deleteMany({ where: { userId: temp.id } });
      await prisma.user.delete({ where: { id: temp.id } });
    }
  });
});

describe("POST /api/teams/:teamId/leave (integration)", () => {
  it("returns 403 OWNER_IMMUTABLE when the owner tries to leave", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/teams/${teamId}/leave`, { method: "POST" });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.OWNER_IMMUTABLE);
  });

  it("lets a non-owner member leave and clears a last team that pointed here", async () => {
    const tempEmail = `inv-leaver-${randomUUID()}@example.com`;
    const temp = await prisma.user.create({
      data: { id: randomUUID(), email: tempEmail, name: "Leaver", emailVerified: true },
    });
    await prisma.teamMember.create({ data: { teamId, userId: temp.id, role: "member" } });
    await prisma.user.update({ where: { id: temp.id }, data: { lastTeamId: teamId } });

    try {
      mockGetSession.mockResolvedValue(authedSession(temp.id, tempEmail));

      const res = await app.request(`/api/teams/${teamId}/leave`, { method: "POST" });
      expect(res.status).toBe(httpStatus.OK);

      const row = await prisma.teamMember.findUnique({
        where: { teamId_userId: { teamId, userId: temp.id } },
      });
      expect(row).toBeNull();

      const user = await prisma.user.findUnique({ where: { id: temp.id } });
      expect(user?.lastTeamId).toBeNull();
    } finally {
      await prisma.teamMember.deleteMany({ where: { userId: temp.id } });
      await prisma.user.delete({ where: { id: temp.id } });
    }
  });
});

describe("POST /api/teams/:teamId/leave on a restricted team (integration)", () => {
  let restrictedTeamId: string;

  beforeAll(async () => {
    const restricted = await prisma.team.create({
      data: {
        name: "Restricted Leave Team",
        slug: `${slugPrefix}-restricted`,
        members: {
          create: [
            { userId: ownerId, role: "owner" },
            { userId: memberId, role: "member" },
          ],
        },
      },
    });
    restrictedTeamId = restricted.id;
  });

  afterAll(async () => {
    await prisma.teamMember.deleteMany({ where: { teamId: restrictedTeamId } });
    await prisma.team.deleteMany({ where: { id: restrictedTeamId } });
  });

  it("still refuses the owner with 403 OWNER_IMMUTABLE rather than the restricted gate", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/teams/${restrictedTeamId}/leave`, { method: "POST" });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.OWNER_IMMUTABLE);
  });

  it("lets a member leave a team that has no plan", async () => {
    mockGetSession.mockResolvedValue(authedSession(memberId, memberEmail));

    const res = await app.request(`/api/teams/${restrictedTeamId}/leave`, { method: "POST" });

    expect(res.status).toBe(httpStatus.OK);
    expect(
      await prisma.teamMember.findUnique({
        where: { teamId_userId: { teamId: restrictedTeamId, userId: memberId } },
      }),
    ).toBeNull();
  });
});
