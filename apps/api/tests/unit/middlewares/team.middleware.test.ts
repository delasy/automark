import type { TeamAccessProjection, TeamRole } from "@huglead/db";
import { errors, httpStatus } from "@huglead/shared/constants";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";
import type { TeamService } from "../../../src/services/team.service.js";
import { lapsedTeamAccess, paidTeamAccess } from "../../helpers/team-access.js";

const { mockGetMembershipAccess } = vi.hoisted(() => ({
  mockGetMembershipAccess: vi.fn<TeamService["getMembershipAccess"]>(),
}));

vi.mock("../../../src/services/index.js", async () => {
  const { actualTeamPlanService } = await import("../../helpers/team-access.js");

  return {
    teamService: { getMembershipAccess: mockGetMembershipAccess },
    teamPlanService: await actualTeamPlanService(),
  };
});

const { requireTeamMembership, requireTeamAdmin, requireTeamOwner } =
  await import("../../../src/middlewares/team.middleware.js");

const TEAM_ID = "22222222-2222-4222-8222-222222222222";

const testUser = {
  id: "u_1",
  email: "alice@example.com",
  name: "Alice",
  emailVerified: true,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  image: null,
  lastTeamId: null,
  lastProductId: null,
};

const baseTeam = {
  id: TEAM_ID,
  name: "Alpha Team",
  slug: "alpha",
  onboardingPlan: null,
  onboardingBillingInterval: null,
  previewUsedAt: null,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  deletedAt: null,
};

const paidAccess = paidTeamAccess(TEAM_ID);
const lapsedAccess = lapsedTeamAccess(TEAM_ID);

function membership(role: TeamRole, access: TeamAccessProjection = paidAccess) {
  return {
    team: { ...baseTeam, members: [{ role }] },
    access,
  };
}

function makeApp(withUser: boolean): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use("*", async (c, next) => {
    c.set("user", withUser ? testUser : null);
    c.set("session", null);
    await next();
  });

  app.get("/membership/:teamId", async (c) => {
    const { team, viewerRole } = await requireTeamMembership(c, c.req.param("teamId"));
    return c.json({ teamId: team.id, role: viewerRole });
  });

  app.get("/admin/:teamId", async (c) => {
    const { team, viewerRole } = await requireTeamAdmin(c, c.req.param("teamId"));
    return c.json({ teamId: team.id, role: viewerRole });
  });

  app.get("/owner/:teamId", async (c) => {
    const { team, viewerRole } = await requireTeamOwner(c, c.req.param("teamId"));
    return c.json({ teamId: team.id, role: viewerRole });
  });

  app.onError((err, c) => {
    if (err instanceof HTTPException) {
      return c.json({ success: false, message: err.message }, err.status);
    }
    return c.json({ success: false, message: "unknown" }, httpStatus.INTERNAL_SERVER_ERROR);
  });

  return app;
}

beforeEach(() => {
  mockGetMembershipAccess.mockReset();
});

describe("requireTeamMembership", () => {
  it("resolves the viewer's team by id and attaches their role", async () => {
    mockGetMembershipAccess.mockResolvedValueOnce(membership("member"));

    const res = await makeApp(true).request(`/membership/${TEAM_ID}`);

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ teamId: TEAM_ID, role: "member" });
    expect(mockGetMembershipAccess).toHaveBeenCalledWith(TEAM_ID, "u_1");
  });

  it("returns 401 UNAUTHORIZED when there is no authenticated user", async () => {
    const res = await makeApp(false).request(`/membership/${TEAM_ID}`);

    expect(res.status).toBe(httpStatus.UNAUTHORIZED);
    expect(await res.json()).toEqual({ success: false, message: errors.UNAUTHORIZED });
  });

  it("returns 404 NOT_FOUND when the viewer isn't a member of a live team with that id", async () => {
    mockGetMembershipAccess.mockResolvedValueOnce(null);

    const res = await makeApp(true).request(`/membership/${TEAM_ID}`);

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(await res.json()).toEqual({ success: false, message: errors.NOT_FOUND });
  });

  it("lets the owner of a team whose plan has lapsed through", async () => {
    mockGetMembershipAccess.mockResolvedValueOnce(membership("owner", lapsedAccess));

    const res = await makeApp(true).request(`/membership/${TEAM_ID}`);

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ teamId: TEAM_ID, role: "owner" });
  });

  it("refuses a member of a team whose plan has lapsed with 402 TEAM_ACCESS_RESTRICTED", async () => {
    mockGetMembershipAccess.mockResolvedValueOnce(membership("member", lapsedAccess));

    const res = await makeApp(true).request(`/membership/${TEAM_ID}`);

    expect(res.status).toBe(httpStatus.PAYMENT_REQUIRED);
    expect(await res.json()).toEqual({ success: false, message: errors.TEAM_ACCESS_RESTRICTED });
  });
});

describe("requireTeamAdmin", () => {
  it("passes through when the caller is the team owner", async () => {
    mockGetMembershipAccess.mockResolvedValueOnce(membership("owner"));

    const res = await makeApp(true).request(`/admin/${TEAM_ID}`);

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ teamId: TEAM_ID, role: "owner" });
  });

  it("passes through when the caller is a team admin", async () => {
    mockGetMembershipAccess.mockResolvedValueOnce(membership("admin"));

    const res = await makeApp(true).request(`/admin/${TEAM_ID}`);

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ teamId: TEAM_ID, role: "admin" });
  });

  it("returns 403 FORBIDDEN when the caller is a plain member", async () => {
    mockGetMembershipAccess.mockResolvedValueOnce(membership("member"));

    const res = await makeApp(true).request(`/admin/${TEAM_ID}`);

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(await res.json()).toEqual({ success: false, message: errors.FORBIDDEN });
  });
});

describe("requireTeamOwner", () => {
  it("passes through when the caller is the team owner", async () => {
    mockGetMembershipAccess.mockResolvedValueOnce(membership("owner"));

    const res = await makeApp(true).request(`/owner/${TEAM_ID}`);

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ teamId: TEAM_ID, role: "owner" });
  });

  it("returns 403 FORBIDDEN when the caller is a non-owner member", async () => {
    mockGetMembershipAccess.mockResolvedValueOnce(membership("admin"));

    const res = await makeApp(true).request(`/owner/${TEAM_ID}`);

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(await res.json()).toEqual({ success: false, message: errors.FORBIDDEN });
  });
});
