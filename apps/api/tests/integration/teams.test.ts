import { e2e, errors, httpStatus } from "@huglead/shared/constants";
import {
  TeamRosterResponseSchema,
  type ErrorResponse,
  type LastTeamResponse,
  type SlugAvailableResponse,
  type SuccessResponse,
  type TeamListResponse,
  type TeamMembershipResponse,
  type TeamResponse,
} from "@huglead/shared/dtos";
import {
  teamSlugSchema,
  type CreateTeamBody,
  type UpdateTeamBody,
} from "@huglead/shared/validators";
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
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

const ownerEmail = `teams-owner-${randomUUID()}@example.com`;
const outsiderEmail = `teams-outsider-${randomUUID()}@example.com`;
const slugPrefix = `t${randomUUID().slice(0, 6)}`;

const WEB_APP_DIR = new URL("../../../web/src/app/", import.meta.url);
const ROUTE_GROUP = /^\(.+\)$/;
const NON_SEGMENT = /^[[_@]/;

function topLevelWebSegments(dir: URL): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (!entry.isDirectory() || NON_SEGMENT.test(entry.name)) {
      return [];
    }

    return ROUTE_GROUP.test(entry.name)
      ? topLevelWebSegments(new URL(`${entry.name}/`, dir))
      : [entry.name];
  });
}

const webSegments = [...new Set(topLevelWebSegments(WEB_APP_DIR))]
  .filter((segment) => teamSlugSchema.safeParse(segment).success)
  .sort();

let ownerId: string;
let outsiderId: string;
let homeTeamId: string;

function liveSubscription() {
  return {
    create: {
      plan: "team" as const,
      paddleSubscriptionId: `sub_${randomUUID()}`,
      status: "active" as const,
    },
  };
}

function authedSession(id: string, email: string) {
  return {
    user: {
      id,
      email,
      name: "Teams Integration",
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
    data: { id: randomUUID(), email: ownerEmail, name: "Teams Owner", emailVerified: true },
  });
  ownerId = owner.id;

  const outsider = await prisma.user.create({
    data: { id: randomUUID(), email: outsiderEmail, name: "Teams Outsider", emailVerified: true },
  });
  outsiderId = outsider.id;

  const home = await prisma.team.create({
    data: {
      name: "Owner Home",
      slug: `${slugPrefix}-home`,
      subscription: liveSubscription(),
      members: { create: { userId: ownerId, role: "owner" } },
    },
  });
  homeTeamId = home.id;
});

afterAll(async () => {
  await prisma.team.deleteMany({
    where: { members: { some: { userId: { in: [ownerId, outsiderId] } } } },
  });
  await prisma.user.deleteMany({ where: { id: { in: [ownerId, outsiderId] } } });
  await prisma.$disconnect();
});

beforeEach(() => {
  mockGetSession.mockReset();
});

describe("POST /api/teams (integration)", () => {
  it("creates a team with an owner membership and sets the creator's last team", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const body: CreateTeamBody = { name: "Created Team", slug: `${slugPrefix}-created` };
    const res = await app.request("/api/teams", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(res.status).toBe(httpStatus.CREATED);
    const json = (await res.json()) as TeamResponse;
    expect(json.success).toBe(true);
    expect(json.data.name).toBe("Created Team");
    expect(json.data.slug).toBe(`${slugPrefix}-created`);
    expect(json.data.viewerRole).toBe("owner");

    const member = await prisma.teamMember.findUnique({
      where: { teamId_userId: { teamId: json.data.id, userId: ownerId } },
    });
    expect(member?.role).toBe("owner");

    const user = await prisma.user.findUnique({ where: { id: ownerId } });
    expect(user?.lastTeamId).toBe(json.data.id);
  });

  it("returns a roster for the created team that parses with the shared roster schema", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const body: CreateTeamBody = { name: "Roster Team", slug: `${slugPrefix}-roster` };
    const created = await app.request("/api/teams", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    expect(created.status).toBe(httpStatus.CREATED);
    const team = (await created.json()) as TeamResponse;

    const res = await app.request(`/api/teams/${team.data.id}/members`);
    expect(res.status).toBe(httpStatus.OK);

    const roster = TeamRosterResponseSchema.parse(await res.json());
    expect(roster.data.members).toEqual([
      expect.objectContaining({ userId: ownerId, role: "owner" }),
    ]);
  });

  it("returns 400 INVALID_DATA for an invalid slug format", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await app.request("/api/teams", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Bad Slug", slug: "-bad-" }),
    });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.INVALID_DATA);
  });

  it("returns 400 INVALID_DATA when the team name contains a link", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const body: CreateTeamBody = { name: "Join us at www.evil.com", slug: `${slugPrefix}-linky` };
    const res = await app.request("/api/teams", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    const json = (await res.json()) as ErrorResponse;
    expect(json.message).toBe(errors.INVALID_DATA);
    expect(json.details?.map((detail) => detail.message)).toContain("Cannot contain links");
  });

  it("returns 400 INVALID_DATA when the team name contains angle brackets", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const body: CreateTeamBody = { name: "Team <Rocket>", slug: `${slugPrefix}-brackets` };
    const res = await app.request("/api/teams", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    const json = (await res.json()) as ErrorResponse;
    expect(json.message).toBe(errors.INVALID_DATA);
    expect(json.details?.map((detail) => detail.message)).toContain(
      "Cannot contain < or > characters",
    );
  });

  it("returns 409 CONFLICT for a reserved slug", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await app.request("/api/teams", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Reserved", slug: "settings" }),
    });

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.CONFLICT);
  });

  it("returns 409 CONFLICT when the slug is already taken", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const slug = `${slugPrefix}-dup`;
    const first = await app.request("/api/teams", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "First", slug }),
    });
    expect(first.status).toBe(httpStatus.CREATED);

    const second = await app.request("/api/teams", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Second", slug }),
    });

    expect(second.status).toBe(httpStatus.CONFLICT);
    expect(((await second.json()) as ErrorResponse).message).toBe(errors.CONFLICT);
  });
});

describe("POST /api/teams plan access (integration)", () => {
  async function createTeam(slug: string, headers: Record<string, string>): Promise<Response> {
    const body: CreateTeamBody = { name: "Access Team", slug };

    return app.request("/api/teams", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  }

  async function readSubscription(teamId: string) {
    return prisma.teamSubscription.findUnique({ where: { teamId } });
  }

  it("keeps a new team locked, with no plan, until its owner checks out", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await createTeam(`${slugPrefix}-locked`, {});

    expect(res.status).toBe(httpStatus.CREATED);
    const json = (await res.json()) as TeamResponse;
    expect(json.data).toMatchObject({ accessState: "restricted", onboardingRequired: true });
    expect(await readSubscription(json.data.id)).toBeNull();
  });

  it("seeds an E2E fixture team an active Team subscription, unlocked", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await createTeam(`${slugPrefix}-fixture`, {
      [e2e.TEAM_FIXTURE_ACCESS_HEADER]: e2e.TEAM_FIXTURE_ACCESS_VALUE,
    });

    expect(res.status).toBe(httpStatus.CREATED);
    const json = (await res.json()) as TeamResponse;
    expect(json.data).toMatchObject({ accessState: "normal", onboardingRequired: false });
    expect(await readSubscription(json.data.id)).toMatchObject({ plan: "team", status: "active" });
  });

  it("keeps a team sent with an unknown fixture value locked", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await createTeam(`${slugPrefix}-notfixture`, {
      [e2e.TEAM_FIXTURE_ACCESS_HEADER]: "nope",
    });

    expect(res.status).toBe(httpStatus.CREATED);
    const json = (await res.json()) as TeamResponse;
    expect(json.data).toMatchObject({ accessState: "restricted", onboardingRequired: true });
    expect(await readSubscription(json.data.id)).toBeNull();
  });
});

describe("GET /api/teams (integration)", () => {
  it("lists the teams the current user is a member of", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const res = await app.request("/api/teams");
    expect(res.status).toBe(httpStatus.OK);

    const json = (await res.json()) as TeamListResponse;
    expect(json.success).toBe(true);
    expect(json.data.some((t) => t.id === homeTeamId)).toBe(true);
    expect(json.data.every((t) => t.viewerRole === "owner")).toBe(true);
  });

  it("names the team the user last opened, even when it is not the newest", async () => {
    const email = `teams-list-last-${randomUUID()}@example.com`;
    const user = await prisma.user.create({
      data: { id: randomUUID(), email, name: "List Last", emailVerified: true },
    });
    const older = await prisma.team.create({
      data: {
        name: "Older",
        slug: `${slugPrefix}-list-older`,
        subscription: liveSubscription(),
        members: { create: { userId: user.id, role: "owner" } },
      },
    });
    await prisma.team.create({
      data: {
        name: "Newer",
        slug: `${slugPrefix}-list-newer`,
        subscription: liveSubscription(),
        members: { create: { userId: user.id, role: "owner" } },
      },
    });

    try {
      mockGetSession.mockResolvedValue(authedSession(user.id, email));

      const seen = await app.request(`/api/teams/${older.id}/seen`, { method: "POST" });
      expect(seen.status).toBe(httpStatus.OK);

      const res = await app.request("/api/teams");
      expect(res.status).toBe(httpStatus.OK);
      const json = (await res.json()) as TeamListResponse;
      expect(json.lastTeamId).toBe(older.id);
    } finally {
      await prisma.user.update({ where: { id: user.id }, data: { lastTeamId: null } });
      await prisma.team.deleteMany({ where: { members: { some: { userId: user.id } } } });
      await prisma.user.delete({ where: { id: user.id } });
    }
  });

  it("returns a null lastTeamId when the last team is no longer accessible", async () => {
    const email = `teams-list-gone-${randomUUID()}@example.com`;
    const user = await prisma.user.create({
      data: { id: randomUUID(), email, name: "List Gone", emailVerified: true },
    });
    await prisma.team.create({
      data: {
        name: "Kept",
        slug: `${slugPrefix}-list-kept`,
        subscription: liveSubscription(),
        members: { create: { userId: user.id, role: "owner" } },
      },
    });
    const gone = await prisma.team.create({
      data: {
        name: "Gone",
        slug: `${slugPrefix}-list-gone`,
        deletedAt: new Date(),
        members: { create: { userId: user.id, role: "owner" } },
      },
    });
    await prisma.user.update({ where: { id: user.id }, data: { lastTeamId: gone.id } });

    try {
      mockGetSession.mockResolvedValue(authedSession(user.id, email));

      const res = await app.request("/api/teams");
      expect(res.status).toBe(httpStatus.OK);
      const json = (await res.json()) as TeamListResponse;
      expect(json.lastTeamId).toBeNull();
    } finally {
      await prisma.user.update({ where: { id: user.id }, data: { lastTeamId: null } });
      await prisma.team.deleteMany({ where: { members: { some: { userId: user.id } } } });
      await prisma.user.delete({ where: { id: user.id } });
    }
  });
});

describe("GET /api/teams/membership (integration)", () => {
  async function membershipOf(userId: string, email: string, slug: string): Promise<boolean> {
    mockGetSession.mockResolvedValueOnce(authedSession(userId, email));

    const res = await app.request(`/api/teams/membership?slug=${slug}`);
    expect(res.status).toBe(httpStatus.OK);

    return ((await res.json()) as TeamMembershipResponse).data.member;
  }

  it("tells the caller whether they belong to the team with the slug", async () => {
    await expect(membershipOf(ownerId, ownerEmail, `${slugPrefix}-home`)).resolves.toBe(true);
    await expect(membershipOf(outsiderId, outsiderEmail, `${slugPrefix}-home`)).resolves.toBe(
      false,
    );
  });
});

describe("GET /api/teams/slug-available (integration)", () => {
  it("reports an unused slug as available", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/teams/slug-available?slug=${slugPrefix}-free`);
    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as SlugAvailableResponse).data).toEqual({ available: true });
  });

  it("reports a taken slug as unavailable", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await app.request(`/api/teams/slug-available?slug=${slugPrefix}-home`);
    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as SlugAvailableResponse).data).toEqual({
      available: false,
      reason: "taken",
    });
  });

  it("excludes the given team so re-saving your own slug reads as available", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await app.request(
      `/api/teams/slug-available?slug=${slugPrefix}-home&excludeTeamId=${homeTeamId}`,
    );
    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as SlugAvailableResponse).data).toEqual({ available: true });
  });

  it("reports a reserved word as unavailable", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await app.request("/api/teams/slug-available?slug=settings");
    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as SlugAvailableResponse).data).toEqual({
      available: false,
      reason: "reserved",
    });
  });

  it("finds the web app's top-level routes to check", () => {
    expect(webSegments).toEqual(expect.arrayContaining(["login", "pricing", "signup"]));
  });

  it.each(webSegments)(
    "reports %s, a top-level web route a team url would lose to, as reserved",
    async (slug) => {
      mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

      const res = await app.request(`/api/teams/slug-available?slug=${slug}`);
      expect(res.status).toBe(httpStatus.OK);
      expect(((await res.json()) as SlugAvailableResponse).data).toEqual({
        available: false,
        reason: "reserved",
      });
    },
  );

  it("leaves a slug that merely starts with a reserved word available", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await app.request("/api/teams/slug-available?slug=pricing-co");
    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as SlugAvailableResponse).data).toEqual({ available: true });
  });

  it("reports an invalid format as unavailable", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const res = await app.request("/api/teams/slug-available?slug=ab");
    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as SlugAvailableResponse).data).toEqual({
      available: false,
      reason: "invalid",
    });
  });
});

describe("the team's access state on team reads (integration)", () => {
  it("answers the same access state on every team read, subscribed or not", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
    const paid = await prisma.team.create({
      data: {
        name: "Paid access",
        slug: `${slugPrefix}-paid-access`,
        subscription: liveSubscription(),
        members: { create: { userId: ownerId, role: "owner" } },
      },
    });
    const unpaid = await prisma.team.create({
      data: {
        name: "Unpaid access",
        slug: `${slugPrefix}-unpaid-access`,
        members: { create: { userId: ownerId, role: "owner" } },
      },
    });
    const { lastTeamId } = await prisma.user.findUniqueOrThrow({
      where: { id: ownerId },
      select: { lastTeamId: true },
    });

    const renamed = async (teamId: string) => {
      const body: UpdateTeamBody = { name: "Renamed access" };
      const res = await app.request(`/api/teams/${teamId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      expect(res.status).toBe(httpStatus.OK);
      return ((await res.json()) as TeamResponse).data;
    };
    const listed = async (teamId: string) => {
      const res = await app.request("/api/teams");
      expect(res.status).toBe(httpStatus.OK);
      return ((await res.json()) as TeamListResponse).data.find((team) => team.id === teamId);
    };
    const landedOn = async (teamId: string) => {
      await prisma.user.update({ where: { id: ownerId }, data: { lastTeamId: teamId } });
      const res = await app.request("/api/teams/last");
      expect(res.status).toBe(httpStatus.OK);
      return ((await res.json()) as LastTeamResponse).data.team;
    };
    const paidPlan = { id: paid.id, accessState: "normal", onboardingRequired: false };
    const unpaidPlan = { id: unpaid.id, accessState: "restricted", onboardingRequired: true };

    try {
      expect(await renamed(paid.id)).toMatchObject(paidPlan);
      expect(await listed(paid.id)).toMatchObject(paidPlan);
      expect(await landedOn(paid.id)).toMatchObject(paidPlan);
      expect(await renamed(unpaid.id)).toMatchObject(unpaidPlan);
      expect(await listed(unpaid.id)).toMatchObject(unpaidPlan);
      expect(await landedOn(unpaid.id)).toMatchObject(unpaidPlan);
    } finally {
      await prisma.user.update({ where: { id: ownerId }, data: { lastTeamId } });
    }
  });
});

describe("PATCH /api/teams/:teamId (integration)", () => {
  it("updates the name and slug for the owner", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const created = await prisma.team.create({
      data: {
        name: "Editable",
        slug: `${slugPrefix}-edit`,
        subscription: liveSubscription(),
        members: { create: { userId: ownerId, role: "owner" } },
      },
    });

    const body: UpdateTeamBody = { name: "Edited", slug: `${slugPrefix}-edited` };
    const res = await app.request(`/api/teams/${created.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as TeamResponse;
    expect(json.data.name).toBe("Edited");
    expect(json.data.slug).toBe(`${slugPrefix}-edited`);

    const row = await prisma.team.findUnique({ where: { id: created.id } });
    expect(row?.slug).toBe(`${slugPrefix}-edited`);
  });

  it("returns 400 INVALID_DATA when the updated team name contains a link", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession(ownerId, ownerEmail));

    const body: UpdateTeamBody = { name: "WWW.EVIL.COM deals" };
    const res = await app.request(`/api/teams/${homeTeamId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    const json = (await res.json()) as ErrorResponse;
    expect(json.message).toBe(errors.INVALID_DATA);
    expect(json.details?.map((detail) => detail.message)).toContain("Cannot contain links");
  });

  it("returns 409 CONFLICT when the new slug is taken by another team", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const target = await prisma.team.create({
      data: {
        name: "Target",
        slug: `${slugPrefix}-target`,
        subscription: liveSubscription(),
        members: { create: { userId: ownerId, role: "owner" } },
      },
    });

    const res = await app.request(`/api/teams/${target.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug: `${slugPrefix}-home` }),
    });

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.CONFLICT);
  });

  it("returns 409 CONFLICT when the new slug would shadow the pricing page", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const renamed = await prisma.team.create({
      data: {
        name: "Renamed",
        slug: `${slugPrefix}-renamed`,
        subscription: liveSubscription(),
        members: { create: { userId: ownerId, role: "owner" } },
      },
    });

    const body: UpdateTeamBody = { slug: "pricing" };
    const res = await app.request(`/api/teams/${renamed.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.CONFLICT);

    const row = await prisma.team.findUnique({ where: { id: renamed.id } });
    expect(row?.slug).toBe(`${slugPrefix}-renamed`);
  });

  it("returns 403 FORBIDDEN when a non-owner member tries to update", async () => {
    mockGetSession.mockResolvedValue(authedSession(outsiderId, outsiderEmail));

    const shared = await prisma.team.create({
      data: {
        name: "Shared",
        slug: `${slugPrefix}-shared`,
        members: {
          create: [
            { userId: ownerId, role: "owner" },
            { userId: outsiderId, role: "member" },
          ],
        },
        subscription: liveSubscription(),
      },
    });

    const res = await app.request(`/api/teams/${shared.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Hacked" }),
    });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.FORBIDDEN);
  });

  it("returns 404 NOT_FOUND when the caller is not a member of the team", async () => {
    mockGetSession.mockResolvedValue(authedSession(outsiderId, outsiderEmail));

    const res = await app.request(`/api/teams/${homeTeamId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Nope" }),
    });

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.NOT_FOUND);
  });
});

describe("DELETE /api/teams/:teamId (integration)", () => {
  it("soft-deletes the team and its memberships for the owner", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const team = await prisma.team.create({
      data: {
        name: "Disposable",
        slug: `${slugPrefix}-disposable`,
        members: { create: { userId: ownerId, role: "owner" } },
      },
    });

    const res = await app.request(`/api/teams/${team.id}`, { method: "DELETE" });
    expect(res.status).toBe(httpStatus.OK);
    expect((await res.json()) as SuccessResponse).toEqual({ success: true });

    const row = await prisma.team.findUnique({ where: { id: team.id } });
    expect(row?.deletedAt).not.toBeNull();

    const members = await prisma.teamMember.findMany({ where: { teamId: team.id } });
    expect(members).toHaveLength(0);
  });

  it("returns 409 CONFLICT when it is the acting user's last team", async () => {
    const soloEmail = `teams-solo-${randomUUID()}@example.com`;
    const solo = await prisma.user.create({
      data: { id: randomUUID(), email: soloEmail, name: "Solo", emailVerified: true },
    });
    const onlyTeam = await prisma.team.create({
      data: {
        name: "Only",
        slug: `${slugPrefix}-only`,
        subscription: liveSubscription(),
        members: { create: { userId: solo.id, role: "owner" } },
      },
    });

    try {
      mockGetSession.mockResolvedValue(authedSession(solo.id, soloEmail));

      const res = await app.request(`/api/teams/${onlyTeam.id}`, { method: "DELETE" });
      expect(res.status).toBe(httpStatus.CONFLICT);
      expect(((await res.json()) as ErrorResponse).message).toBe(errors.CONFLICT);
    } finally {
      await prisma.team.deleteMany({ where: { members: { some: { userId: solo.id } } } });
      await prisma.user.delete({ where: { id: solo.id } });
    }
  });

  it("returns 403 FORBIDDEN when a non-owner member tries to delete", async () => {
    mockGetSession.mockResolvedValue(authedSession(outsiderId, outsiderEmail));

    const shared = await prisma.team.create({
      data: {
        name: "SharedDelete",
        slug: `${slugPrefix}-shareddel`,
        members: {
          create: [
            { userId: ownerId, role: "owner" },
            { userId: outsiderId, role: "member" },
          ],
        },
        subscription: liveSubscription(),
      },
    });

    const res = await app.request(`/api/teams/${shared.id}`, { method: "DELETE" });
    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.FORBIDDEN);
  });
});

describe("POST /api/teams/:teamId/seen (integration)", () => {
  it("records the team as the acting user's last seen team", async () => {
    mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));

    const team = await prisma.team.create({
      data: {
        name: "Seen",
        slug: `${slugPrefix}-seen`,
        subscription: liveSubscription(),
        members: { create: { userId: ownerId, role: "owner" } },
      },
    });

    const res = await app.request(`/api/teams/${team.id}/seen`, { method: "POST" });
    expect(res.status).toBe(httpStatus.OK);
    expect((await res.json()) as SuccessResponse).toEqual({ success: true });

    const user = await prisma.user.findUnique({ where: { id: ownerId } });
    expect(user?.lastTeamId).toBe(team.id);
  });

  it("returns 404 NOT_FOUND when the caller is not a member of the team", async () => {
    mockGetSession.mockResolvedValue(authedSession(outsiderId, outsiderEmail));

    const res = await app.request(`/api/teams/${homeTeamId}/seen`, { method: "POST" });
    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.NOT_FOUND);
  });
});

describe("GET /api/teams/last (integration)", () => {
  it("returns the user's last team when it is set and they are still a member", async () => {
    const email = `teams-last-set-${randomUUID()}@example.com`;
    const user = await prisma.user.create({
      data: { id: randomUUID(), email, name: "Last Set", emailVerified: true },
    });
    const older = await prisma.team.create({
      data: {
        name: "Older",
        slug: `${slugPrefix}-last-older`,
        subscription: liveSubscription(),
        members: { create: { userId: user.id, role: "owner" } },
      },
    });
    await prisma.team.create({
      data: {
        name: "Newer",
        slug: `${slugPrefix}-last-newer`,
        subscription: liveSubscription(),
        members: { create: { userId: user.id, role: "owner" } },
      },
    });
    await prisma.user.update({ where: { id: user.id }, data: { lastTeamId: older.id } });

    try {
      mockGetSession.mockResolvedValue(authedSession(user.id, email));

      const res = await app.request("/api/teams/last");
      expect(res.status).toBe(httpStatus.OK);
      const json = (await res.json()) as LastTeamResponse;
      expect(json.success).toBe(true);
      expect(json.data.team?.id).toBe(older.id);
      expect(json.data.team?.viewerRole).toBe("owner");
    } finally {
      await prisma.user.update({ where: { id: user.id }, data: { lastTeamId: null } });
      await prisma.team.deleteMany({ where: { members: { some: { userId: user.id } } } });
      await prisma.user.delete({ where: { id: user.id } });
    }
  });

  it("falls back to the newest team when the user has no last team", async () => {
    const email = `teams-last-null-${randomUUID()}@example.com`;
    const user = await prisma.user.create({
      data: { id: randomUUID(), email, name: "Last Null", emailVerified: true },
    });
    await prisma.team.create({
      data: {
        name: "Old",
        slug: `${slugPrefix}-newest-old`,
        subscription: liveSubscription(),
        members: { create: { userId: user.id, role: "owner" } },
      },
    });
    const newest = await prisma.team.create({
      data: {
        name: "New",
        slug: `${slugPrefix}-newest-new`,
        subscription: liveSubscription(),
        members: { create: { userId: user.id, role: "owner" } },
      },
    });

    try {
      mockGetSession.mockResolvedValue(authedSession(user.id, email));

      const res = await app.request("/api/teams/last");
      expect(res.status).toBe(httpStatus.OK);
      const json = (await res.json()) as LastTeamResponse;
      expect(json.data.team?.id).toBe(newest.id);
    } finally {
      await prisma.team.deleteMany({ where: { members: { some: { userId: user.id } } } });
      await prisma.user.delete({ where: { id: user.id } });
    }
  });

  it("falls back to the newest team when the last team is no longer accessible", async () => {
    const email = `teams-last-gone-${randomUUID()}@example.com`;
    const user = await prisma.user.create({
      data: { id: randomUUID(), email, name: "Last Gone", emailVerified: true },
    });
    const fallback = await prisma.team.create({
      data: {
        name: "Fallback",
        slug: `${slugPrefix}-gone-fallback`,
        subscription: liveSubscription(),
        members: { create: { userId: user.id, role: "owner" } },
      },
    });
    const gone = await prisma.team.create({
      data: {
        name: "Gone",
        slug: `${slugPrefix}-gone-deleted`,
        deletedAt: new Date(),
        members: { create: { userId: user.id, role: "owner" } },
      },
    });
    await prisma.user.update({ where: { id: user.id }, data: { lastTeamId: gone.id } });

    try {
      mockGetSession.mockResolvedValue(authedSession(user.id, email));

      const res = await app.request("/api/teams/last");
      expect(res.status).toBe(httpStatus.OK);
      const json = (await res.json()) as LastTeamResponse;
      expect(json.data.team?.id).toBe(fallback.id);
    } finally {
      await prisma.user.update({ where: { id: user.id }, data: { lastTeamId: null } });
      await prisma.team.deleteMany({ where: { members: { some: { userId: user.id } } } });
      await prisma.user.delete({ where: { id: user.id } });
    }
  });

  it("returns a null team when the user belongs to no team", async () => {
    const email = `teams-last-none-${randomUUID()}@example.com`;
    const user = await prisma.user.create({
      data: { id: randomUUID(), email, name: "Last None", emailVerified: true },
    });

    try {
      mockGetSession.mockResolvedValue(authedSession(user.id, email));

      const res = await app.request("/api/teams/last");
      expect(res.status).toBe(httpStatus.OK);
      const json = (await res.json()) as LastTeamResponse;
      expect(json.data.team).toBeNull();
    } finally {
      await prisma.user.delete({ where: { id: user.id } });
    }
  });
});
