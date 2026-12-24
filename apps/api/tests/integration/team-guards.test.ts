import { errors, httpStatus } from "@huglead/shared/constants";
import type { ErrorResponse, TeamRosterResponse } from "@huglead/shared/dtos";
import { afterAll, describe, expect, it, vi } from "vitest";
import { sessionClient, type SessionTestUser } from "../helpers/session-client.js";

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
const { endPlan, removeSeededTeams, seedPaidTeam } = await import("../helpers/team-roster.js");

const web = sessionClient(app, mockGetSession);

async function readRoster(user: SessionTestUser, teamId: string): Promise<Response> {
  return web(user, "GET", `/teams/${teamId}/members`);
}

async function errorMessage(res: Response): Promise<string> {
  return ((await res.json()) as ErrorResponse).message;
}

afterAll(async () => {
  await removeSeededTeams();
});

describe("team guards on the request after a change (integration)", () => {
  it("refuses a member with 404 NOT_FOUND on the request after they're removed from the team", async () => {
    const { teamId, member } = await seedPaidTeam();
    expect((await readRoster(member, teamId)).status).toBe(httpStatus.OK);

    await prisma.teamMember.deleteMany({ where: { teamId, userId: member.id } });
    const res = await readRoster(member, teamId);

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(await errorMessage(res)).toBe(errors.NOT_FOUND);
  });

  it("refuses a member with 402 TEAM_ACCESS_RESTRICTED on the request after the team's plan lapses", async () => {
    const team = await seedPaidTeam();
    expect((await readRoster(team.member, team.teamId)).status).toBe(httpStatus.OK);

    await endPlan(team);
    const res = await readRoster(team.member, team.teamId);

    expect(res.status).toBe(httpStatus.PAYMENT_REQUIRED);
    expect(await errorMessage(res)).toBe(errors.TEAM_ACCESS_RESTRICTED);
  });

  it("still shows the owner the roster of a team whose plan has lapsed", async () => {
    const team = await seedPaidTeam();
    await endPlan(team);

    const res = await readRoster(team.owner, team.teamId);

    expect(res.status).toBe(httpStatus.OK);
    const body = (await res.json()) as TeamRosterResponse;
    expect(body.data.members.map((member) => member.userId).toSorted()).toEqual(
      [team.owner, team.admin, team.member].map(({ id }) => id).toSorted(),
    );
  });
});
