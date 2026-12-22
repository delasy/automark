import { errors, httpStatus } from "@automark/shared/constants";
import type { ErrorResponse, TeamRosterResponse } from "@automark/shared/dtos";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";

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

const TAG = `team-guards-${randomUUID().slice(0, 8)}`;
const teamIds: string[] = [];
const userIds: string[] = [];

interface GuardedTeam {
  teamId: string;
  ownerId: string;
  memberId: string;
}

function signInAs(userId: string): void {
  mockGetSession.mockResolvedValue({
    user: {
      id: userId,
      email: `${userId}@example.com`,
      name: "Guard User",
      emailVerified: true,
      createdAt: new Date("2026-04-01T00:00:00.000Z"),
      updatedAt: new Date("2026-04-01T00:00:00.000Z"),
      image: null,
    },
    session: { id: `s_${userId}`, userId, expiresAt: new Date("2099-01-01T00:00:00.000Z") },
  });
}

async function seedUser(): Promise<string> {
  const id = randomUUID();
  await prisma.user.create({
    data: { id, name: `Guard ${TAG}`, email: `${id}@example.com`, emailVerified: true },
  });
  userIds.push(id);
  return id;
}

async function seedPaidTeam(): Promise<GuardedTeam> {
  const ownerId = await seedUser();
  const memberId = await seedUser();
  const teamId = randomUUID();
  await prisma.team.create({
    data: {
      id: teamId,
      name: `Guarded ${TAG}`,
      slug: `guarded-${teamId}`,
      members: {
        create: [
          { userId: ownerId, role: "owner" },
          { userId: memberId, role: "member" },
        ],
      },
      subscription: {
        create: { plan: "team", status: "active", paddleSubscriptionId: `sub_${teamId}` },
      },
    },
  });
  teamIds.push(teamId);
  return { teamId, ownerId, memberId };
}

async function readRoster(teamId: string): Promise<Response> {
  return app.request(`/api/teams/${teamId}/members`);
}

async function errorMessage(res: Response): Promise<string> {
  return ((await res.json()) as ErrorResponse).message;
}

afterAll(async () => {
  await prisma.team.deleteMany({ where: { id: { in: teamIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("team guards on the request after a change (integration)", () => {
  it("refuses a member with 404 NOT_FOUND on the request after they're removed from the team", async () => {
    const { teamId, memberId } = await seedPaidTeam();
    signInAs(memberId);
    expect((await readRoster(teamId)).status).toBe(httpStatus.OK);

    await prisma.teamMember.deleteMany({ where: { teamId, userId: memberId } });
    const res = await readRoster(teamId);

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(await errorMessage(res)).toBe(errors.NOT_FOUND);
  });

  it("refuses a member with 402 TEAM_ACCESS_RESTRICTED on the request after the team's plan lapses", async () => {
    const { teamId, memberId } = await seedPaidTeam();
    signInAs(memberId);
    expect((await readRoster(teamId)).status).toBe(httpStatus.OK);

    await prisma.teamSubscription.update({ where: { teamId }, data: { status: "canceled" } });
    const res = await readRoster(teamId);

    expect(res.status).toBe(httpStatus.PAYMENT_REQUIRED);
    expect(await errorMessage(res)).toBe(errors.TEAM_ACCESS_RESTRICTED);
  });

  it("still shows the owner the roster of a team whose plan has lapsed", async () => {
    const { teamId, ownerId, memberId } = await seedPaidTeam();
    await prisma.teamSubscription.update({ where: { teamId }, data: { status: "canceled" } });
    signInAs(ownerId);

    const res = await readRoster(teamId);

    expect(res.status).toBe(httpStatus.OK);
    const body = (await res.json()) as TeamRosterResponse;
    expect(body.data.members.map((member) => member.userId).toSorted()).toEqual(
      [ownerId, memberId].toSorted(),
    );
  });
});
