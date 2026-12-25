import { e2e, errors, httpStatus, time } from "@huglead/shared/constants";
import {
  INVITE_RESEND_THROTTLE_MS,
  InviteTokenResponseSchema,
  type AcceptInviteResponse,
  type ErrorResponse,
  type OrganizationInvitePreviewResponse,
  type OrganizationInviteResponse,
  type OrganizationRosterResponse,
  type SuccessResponse,
} from "@huglead/shared/dtos";
import type { ChangeMemberRoleBody, InviteMemberBody } from "@huglead/shared/validators";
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
const { prisma } = await import("@huglead/db");

const ownerEmail = `inv-owner-${randomUUID()}@example.com`;
const adminEmail = `inv-admin-${randomUUID()}@example.com`;
const memberEmail = `inv-member-${randomUUID()}@example.com`;
const inviteeEmail = `inv-invitee-${randomUUID()}@example.com`;
const slugPrefix = `i${randomUUID().slice(0, 6)}`;

let ownerId: string;
let adminId: string;
let memberId: string;
let inviteeId: string;
let organizationId: string;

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

  const organization = await prisma.organization.create({
    data: {
      name: "Invite Organization",
      slug: `${slugPrefix}-organization`,
      members: {
        create: [
          { userId: ownerId, role: "owner" },
          { userId: adminId, role: "admin" },
          { userId: memberId, role: "member" },
        ],
      },
    },
  });
  organizationId = organization.id;

  await prisma.organizationSubscription.create({
    data: {
      organizationId,
      plan: "organization",
      paddleSubscriptionId: `sub-${randomUUID()}`,
      status: "active",
      currentPeriodStart: new Date("2026-04-01T00:00:00.000Z"),
      currentPeriodEnd: new Date("2026-05-01T00:00:00.000Z"),
    },
  });
});

afterAll(async () => {
  const userIds = [ownerId, adminId, memberId, inviteeId];
  await prisma.organizationSubscription.deleteMany({ where: { organizationId } });
  await prisma.organizationInvite.deleteMany({ where: { organizationId } });
  await prisma.organizationMember.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.organization.deleteMany({ where: { id: organizationId } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

beforeEach(async () => {
  mockGetSession.mockReset();
  await prisma.organizationInvite.deleteMany({ where: { organizationId } });
});

describe("GET /api/organizations/:organizationId/members (integration)", () => {
  it("returns active members and pending invites for any organization member", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    await prisma.organizationInvite.create({
      data: {
        organizationId,
        email: inviteeEmail,
        role: "member",
        token: `tok-${randomUUID()}`,
        invitedById: ownerId,
        expiresAt: new Date(Date.now() + time.ONE_WEEK),
      },
    });

    const res = await app.request(`/api/organizations/${organizationId}/members`);
    expect(res.status).toBe(httpStatus.OK);

    const json = (await res.json()) as OrganizationRosterResponse;
    expect(json.success).toBe(true);
    expect(json.data.members.map((m) => m.role).sort()).toEqual(["admin", "member", "owner"]);
    expect(json.data.invites).toHaveLength(1);
    expect(json.data.invites[0]?.email).toBe(inviteeEmail);
    expect(JSON.stringify(json)).not.toContain("tok-");
  });

  it("lets a plain member view the roster", async () => {
    mockGetSession.mockResolvedValue(authedSession(memberId, memberEmail));

    const res = await app.request(`/api/organizations/${organizationId}/members`);
    expect(res.status).toBe(httpStatus.OK);
  });

  it("returns 404 NOT_FOUND when the caller is not a member", async () => {
    mockGetSession.mockResolvedValue(authedSession(inviteeId, inviteeEmail));

    const res = await app.request(`/api/organizations/${organizationId}/members`);
    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.NOT_FOUND);
  });
});

describe("POST /api/organizations/:organizationId/invites (integration)", () => {
  it("creates a pending invite for an admin caller", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));

    const body: InviteMemberBody = { email: inviteeEmail, role: "member" };
    const res = await app.request(`/api/organizations/${organizationId}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(res.status).toBe(httpStatus.CREATED);
    const json = (await res.json()) as OrganizationInviteResponse;
    expect(json.data.email).toBe(inviteeEmail);
    expect(json.data.role).toBe("member");

    const row = await prisma.organizationInvite.findFirst({
      where: { organizationId, email: inviteeEmail },
    });
    expect(row).not.toBeNull();
    expect(row?.acceptedAt).toBeNull();
  });

  it("returns the new invite cooling down until one throttle window after it was sent", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));

    const body: InviteMemberBody = { email: inviteeEmail, role: "member" };
    const res = await app.request(`/api/organizations/${organizationId}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    const json = (await res.json()) as OrganizationInviteResponse;
    const row = await prisma.organizationInvite.findUniqueOrThrow({ where: { id: json.data.id } });
    expect(json.data.resendableAt).toBe(
      new Date(row.lastSentAt.getTime() + INVITE_RESEND_THROTTLE_MS).toISOString(),
    );
    expect(json.data.canResend).toBe(false);
  });

  it("normalizes the invite email to lowercase", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/organizations/${organizationId}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: inviteeEmail.toUpperCase(), role: "admin" }),
    });

    expect(res.status).toBe(httpStatus.CREATED);
    const json = (await res.json()) as OrganizationInviteResponse;
    expect(json.data.email).toBe(inviteeEmail);
  });

  it("refreshes the existing pending invite instead of creating a duplicate", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const first = await app.request(`/api/organizations/${organizationId}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: inviteeEmail, role: "member" }),
    });
    expect(first.status).toBe(httpStatus.CREATED);
    const firstId = ((await first.json()) as OrganizationInviteResponse).data.id;

    const second = await app.request(`/api/organizations/${organizationId}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: inviteeEmail, role: "admin" }),
    });
    expect(second.status).toBe(httpStatus.CREATED);
    const secondId = ((await second.json()) as OrganizationInviteResponse).data.id;

    expect(secondId).toBe(firstId);
    const rows = await prisma.organizationInvite.findMany({
      where: { organizationId, email: inviteeEmail },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.role).toBe("admin");
  });

  it("returns 409 MEMBER_ALREADY_EXISTS when the email is already an active member", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/organizations/${organizationId}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: memberEmail, role: "member" }),
    });

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.MEMBER_ALREADY_EXISTS);
  });

  it("returns 403 FORBIDDEN when a plain member tries to invite", async () => {
    mockGetSession.mockResolvedValue(authedSession(memberId, memberEmail));

    const res = await app.request(`/api/organizations/${organizationId}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: inviteeEmail, role: "member" }),
    });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.FORBIDDEN);
  });

  it("returns 400 when the role is owner", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/organizations/${organizationId}/invites`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: inviteeEmail, role: "owner" }),
    });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
  });
});

describe("POST /api/organizations/:organizationId/invites without a member limit (integration)", () => {
  it("lets a subscribed owner invite past any earlier plan's member cap", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    const crowdedOrganization = await prisma.organization.create({
      data: {
        name: "Crowded Organization",
        slug: `${slugPrefix}-crowd-${randomUUID().slice(0, 6)}`,
        subscription: {
          create: {
            plan: "organization",
            paddleSubscriptionId: `sub-${randomUUID()}`,
            status: "active",
          },
        },
        members: { create: [{ userId: ownerId, role: "owner" }] },
      },
    });

    try {
      await prisma.organizationInvite.createMany({
        data: Array.from({ length: 12 }, () => ({
          organizationId: crowdedOrganization.id,
          email: `inv-crowd-${randomUUID()}@example.com`,
          role: "member" as const,
          token: `tok-${randomUUID()}`,
          invitedById: ownerId,
          expiresAt: new Date(Date.now() + time.ONE_WEEK),
        })),
      });

      const res = await app.request(`/api/organizations/${crowdedOrganization.id}/invites`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: `inv-crowd-${randomUUID()}@example.com`,
          role: "member",
        } satisfies InviteMemberBody),
      });

      expect(res.status).toBe(httpStatus.CREATED);
    } finally {
      await prisma.organizationInvite.deleteMany({
        where: { organizationId: crowdedOrganization.id },
      });
      await prisma.organizationMember.deleteMany({
        where: { organizationId: crowdedOrganization.id },
      });
      await prisma.organization.deleteMany({ where: { id: crowdedOrganization.id } });
    }
  });
});

describe("POST /api/organizations/:organizationId/invites/:inviteId/resend (integration)", () => {
  it("returns 429 TOO_MANY_REQUESTS when resent within the 60s throttle", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    const invite = await prisma.organizationInvite.create({
      data: {
        organizationId,
        email: inviteeEmail,
        role: "member",
        token: `tok-${randomUUID()}`,
        invitedById: ownerId,
        lastSentAt: new Date(),
        expiresAt: new Date(Date.now() + time.ONE_WEEK),
      },
    });

    const res = await app.request(
      `/api/organizations/${organizationId}/invites/${invite.id}/resend`,
      {
        method: "POST",
      },
    );

    expect(res.status).toBe(httpStatus.TOO_MANY_REQUESTS);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.TOO_MANY_REQUESTS);
  });

  it("resends and refreshes expiry once the throttle has elapsed", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    const oldExpiry = new Date(Date.now() + time.ONE_HOUR);
    const invite = await prisma.organizationInvite.create({
      data: {
        organizationId,
        email: inviteeEmail,
        role: "member",
        token: `tok-${randomUUID()}`,
        invitedById: ownerId,
        lastSentAt: new Date(Date.now() - time.FIVE_MINUTES),
        expiresAt: oldExpiry,
      },
    });

    const res = await app.request(
      `/api/organizations/${organizationId}/invites/${invite.id}/resend`,
      {
        method: "POST",
      },
    );

    expect(res.status).toBe(httpStatus.OK);
    const row = await prisma.organizationInvite.findUnique({ where: { id: invite.id } });
    expect(row?.expiresAt.getTime()).toBeGreaterThan(oldExpiry.getTime());
  });

  it("restarts the cooldown, dating the next resend one throttle window after this send", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    const invite = await prisma.organizationInvite.create({
      data: {
        organizationId,
        email: inviteeEmail,
        role: "member",
        token: `tok-${randomUUID()}`,
        invitedById: ownerId,
        lastSentAt: new Date("2026-04-01T00:00:00.000Z"),
        expiresAt: new Date(Date.now() + time.ONE_WEEK),
      },
    });

    const res = await app.request(
      `/api/organizations/${organizationId}/invites/${invite.id}/resend`,
      {
        method: "POST",
      },
    );

    const json = (await res.json()) as OrganizationInviteResponse;
    const row = await prisma.organizationInvite.findUniqueOrThrow({ where: { id: invite.id } });
    expect(row.lastSentAt.getTime()).toBeGreaterThan(invite.lastSentAt.getTime());
    expect(json.data.resendableAt).toBe(
      new Date(row.lastSentAt.getTime() + INVITE_RESEND_THROTTLE_MS).toISOString(),
    );
    expect(json.data.canResend).toBe(false);
  });

  it("returns 404 NOT_FOUND for an invite that does not belong to the organization", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(
      `/api/organizations/${organizationId}/invites/${randomUUID()}/resend`,
      {
        method: "POST",
      },
    );

    expect(res.status).toBe(httpStatus.NOT_FOUND);
  });
});

describe("DELETE /api/organizations/:organizationId/invites/:inviteId (integration)", () => {
  it("revokes a pending invite for an admin caller", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));
    const invite = await prisma.organizationInvite.create({
      data: {
        organizationId,
        email: inviteeEmail,
        role: "member",
        token: `tok-${randomUUID()}`,
        invitedById: ownerId,
        expiresAt: new Date(Date.now() + time.ONE_WEEK),
      },
    });

    const res = await app.request(`/api/organizations/${organizationId}/invites/${invite.id}`, {
      method: "DELETE",
    });

    expect(res.status).toBe(httpStatus.OK);
    expect((await res.json()) as SuccessResponse).toEqual({ success: true });
    expect(await prisma.organizationInvite.findUnique({ where: { id: invite.id } })).toBeNull();
  });

  it("returns 403 FORBIDDEN when a plain member tries to revoke", async () => {
    mockGetSession.mockResolvedValue(authedSession(memberId, memberEmail));
    const invite = await prisma.organizationInvite.create({
      data: {
        organizationId,
        email: inviteeEmail,
        role: "member",
        token: `tok-${randomUUID()}`,
        invitedById: ownerId,
        expiresAt: new Date(Date.now() + time.ONE_WEEK),
      },
    });

    const res = await app.request(`/api/organizations/${organizationId}/invites/${invite.id}`, {
      method: "DELETE",
    });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
  });
});

describe("GET /api/invites/:token (integration)", () => {
  it("returns the public preview without leaking the token", async () => {
    mockGetSession.mockResolvedValueOnce(null);
    const token = `tok-${randomUUID()}`;
    await prisma.organizationInvite.create({
      data: {
        organizationId,
        email: inviteeEmail,
        role: "admin",
        token,
        invitedById: ownerId,
        expiresAt: new Date(Date.now() + time.ONE_WEEK),
      },
    });

    const res = await app.request(`/api/invites/${token}`);
    expect(res.status).toBe(httpStatus.OK);

    const json = (await res.json()) as OrganizationInvitePreviewResponse;
    expect(json.data).toMatchObject({
      organizationName: "Invite Organization",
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
  const FIXTURE_HEADERS = {
    [e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER]: e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE,
  };

  async function createInvite(
    acceptedAt: Date | null = null,
  ): Promise<{ id: string; token: string }> {
    return prisma.organizationInvite.create({
      data: {
        organizationId,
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

  it("returns 404 NOT_FOUND to a colleague who didn't send the invite", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));
    const invite = await createInvite();

    const res = await getToken(invite.id);

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.NOT_FOUND);
  });
});

describe("POST /api/invites/:token/accept (integration)", () => {
  it("joins the organization when the logged-in email matches the invite", async () => {
    mockGetSession.mockResolvedValue(authedSession(inviteeId, inviteeEmail));
    const token = `tok-${randomUUID()}`;
    await prisma.organizationInvite.create({
      data: {
        organizationId,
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
    expect(json.data.organizationId).toBe(organizationId);

    const membership = await prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId: inviteeId } },
    });
    expect(membership?.role).toBe("member");

    await prisma.organizationMember.delete({
      where: { organizationId_userId: { organizationId, userId: inviteeId } },
    });
  });

  it("returns 403 INVITE_EMAIL_MISMATCH when logged in as a different address", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    const token = `tok-${randomUUID()}`;
    await prisma.organizationInvite.create({
      data: {
        organizationId,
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
    await prisma.organizationInvite.create({
      data: {
        organizationId,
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

  it("returns 402 ORGANIZATION_ACCESS_RESTRICTED and keeps the invite pending once the subscription has ended", async () => {
    mockGetSession.mockResolvedValue(authedSession(inviteeId, inviteeEmail));
    await prisma.organizationSubscription.update({
      where: { organizationId },
      data: { status: "canceled" },
    });
    const token = `tok-${randomUUID()}`;
    await prisma.organizationInvite.create({
      data: {
        organizationId,
        email: inviteeEmail,
        role: "member",
        token,
        invitedById: ownerId,
        expiresAt: new Date(Date.now() + time.ONE_WEEK),
      },
    });

    try {
      const res = await app.request(`/api/invites/${token}/accept`, { method: "POST" });

      expect(res.status).toBe(httpStatus.PAYMENT_REQUIRED);
      expect(((await res.json()) as ErrorResponse).message).toBe(
        errors.ORGANIZATION_ACCESS_RESTRICTED,
      );

      const membership = await prisma.organizationMember.findUnique({
        where: { organizationId_userId: { organizationId, userId: inviteeId } },
      });
      expect(membership).toBeNull();

      const invite = await prisma.organizationInvite.findUnique({ where: { token } });
      expect(invite?.acceptedAt).toBeNull();
    } finally {
      await prisma.organizationSubscription.update({
        where: { organizationId },
        data: { status: "active" },
      });
    }
  });
});

describe("PATCH /api/organizations/:organizationId/members/:userId (integration)", () => {
  it("changes a member role for an admin caller", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));

    const body: ChangeMemberRoleBody = { role: "admin" };
    const res = await app.request(`/api/organizations/${organizationId}/members/${memberId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(res.status).toBe(httpStatus.OK);
    const row = await prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId: memberId } },
    });
    expect(row?.role).toBe("admin");

    await prisma.organizationMember.update({
      where: { organizationId_userId: { organizationId, userId: memberId } },
      data: { role: "member" },
    });
  });

  it("returns 403 OWNER_IMMUTABLE when targeting the owner", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));

    const res = await app.request(`/api/organizations/${organizationId}/members/${ownerId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "member" }),
    });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.OWNER_IMMUTABLE);
  });

  it("returns 403 FORBIDDEN when a plain member tries to change a role", async () => {
    mockGetSession.mockResolvedValue(authedSession(memberId, memberEmail));

    const res = await app.request(`/api/organizations/${organizationId}/members/${adminId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "member" }),
    });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.FORBIDDEN);
  });
});

describe("DELETE /api/organizations/:organizationId/members/:userId (integration)", () => {
  it("returns 403 OWNER_IMMUTABLE when removing the owner", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));

    const res = await app.request(`/api/organizations/${organizationId}/members/${ownerId}`, {
      method: "DELETE",
    });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.OWNER_IMMUTABLE);
  });

  it("returns 403 SELF_REMOVAL_FORBIDDEN when removing yourself", async () => {
    mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));

    const res = await app.request(`/api/organizations/${organizationId}/members/${adminId}`, {
      method: "DELETE",
    });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.SELF_REMOVAL_FORBIDDEN);
  });

  it("removes a member for an admin caller", async () => {
    const tempEmail = `inv-temp-${randomUUID()}@example.com`;
    const temp = await prisma.user.create({
      data: { id: randomUUID(), email: tempEmail, name: "Temp", emailVerified: true },
    });
    await prisma.organizationMember.create({
      data: { organizationId, userId: temp.id, role: "member" },
    });

    try {
      mockGetSession.mockResolvedValue(authedSession(adminId, adminEmail));

      const res = await app.request(`/api/organizations/${organizationId}/members/${temp.id}`, {
        method: "DELETE",
      });

      expect(res.status).toBe(httpStatus.OK);
      const row = await prisma.organizationMember.findUnique({
        where: { organizationId_userId: { organizationId, userId: temp.id } },
      });
      expect(row).toBeNull();
    } finally {
      await prisma.organizationMember.deleteMany({ where: { userId: temp.id } });
      await prisma.user.delete({ where: { id: temp.id } });
    }
  });
});

describe("POST /api/organizations/:organizationId/leave (integration)", () => {
  it("returns 403 OWNER_IMMUTABLE when the owner tries to leave", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/organizations/${organizationId}/leave`, { method: "POST" });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.OWNER_IMMUTABLE);
  });

  it("lets a non-owner member leave and clears a last organization that pointed here", async () => {
    const tempEmail = `inv-leaver-${randomUUID()}@example.com`;
    const temp = await prisma.user.create({
      data: { id: randomUUID(), email: tempEmail, name: "Leaver", emailVerified: true },
    });
    await prisma.organizationMember.create({
      data: { organizationId, userId: temp.id, role: "member" },
    });
    await prisma.user.update({
      where: { id: temp.id },
      data: { lastOrganizationId: organizationId },
    });

    try {
      mockGetSession.mockResolvedValue(authedSession(temp.id, tempEmail));

      const res = await app.request(`/api/organizations/${organizationId}/leave`, {
        method: "POST",
      });
      expect(res.status).toBe(httpStatus.OK);

      const row = await prisma.organizationMember.findUnique({
        where: { organizationId_userId: { organizationId, userId: temp.id } },
      });
      expect(row).toBeNull();

      const user = await prisma.user.findUnique({ where: { id: temp.id } });
      expect(user?.lastOrganizationId).toBeNull();
    } finally {
      await prisma.organizationMember.deleteMany({ where: { userId: temp.id } });
      await prisma.user.delete({ where: { id: temp.id } });
    }
  });
});

describe("POST /api/organizations/:organizationId/leave on a restricted organization (integration)", () => {
  let restrictedOrganizationId: string;

  beforeAll(async () => {
    const restricted = await prisma.organization.create({
      data: {
        name: "Restricted Leave Organization",
        slug: `${slugPrefix}-restricted`,
        members: {
          create: [
            { userId: ownerId, role: "owner" },
            { userId: memberId, role: "member" },
          ],
        },
      },
    });
    restrictedOrganizationId = restricted.id;
  });

  afterAll(async () => {
    await prisma.organizationMember.deleteMany({
      where: { organizationId: restrictedOrganizationId },
    });
    await prisma.organization.deleteMany({ where: { id: restrictedOrganizationId } });
  });

  it("still refuses the owner with 403 OWNER_IMMUTABLE rather than the restricted gate", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/organizations/${restrictedOrganizationId}/leave`, {
      method: "POST",
    });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.OWNER_IMMUTABLE);
  });

  it("lets a member leave an organization that has no plan", async () => {
    mockGetSession.mockResolvedValue(authedSession(memberId, memberEmail));

    const res = await app.request(`/api/organizations/${restrictedOrganizationId}/leave`, {
      method: "POST",
    });

    expect(res.status).toBe(httpStatus.OK);
    expect(
      await prisma.organizationMember.findUnique({
        where: {
          organizationId_userId: { organizationId: restrictedOrganizationId, userId: memberId },
        },
      }),
    ).toBeNull();
  });
});
