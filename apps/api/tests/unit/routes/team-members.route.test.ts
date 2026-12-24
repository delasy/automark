import { OpenAPIHono } from "@hono/zod-openapi";
import { httpStatus } from "@huglead/shared/constants";
import { HTTPException } from "hono/http-exception";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";
import type { TeamRosterService } from "../../../src/services/team-roster.service.js";
import type { TeamService } from "../../../src/services/team.service.js";
import { withPaidAccess } from "../../helpers/team-access.js";

const { mockGetMembershipAccess, mockRemoveMember, mockLeave } = vi.hoisted(() => ({
  mockGetMembershipAccess: vi.fn<TeamService["getMembershipAccess"]>(),
  mockRemoveMember: vi.fn<TeamRosterService["removeMember"]>(),
  mockLeave: vi.fn<TeamRosterService["leave"]>(),
}));

vi.mock("../../../src/services/index.js", async () => {
  const { actualTeamPlanService } = await import("../../helpers/team-access.js");

  return {
    teamService: { getMembershipAccess: mockGetMembershipAccess },
    teamPlanService: await actualTeamPlanService(),
    teamRosterService: { removeMember: mockRemoveMember, leave: mockLeave },
  };
});

const { teamMembersRemoveRoute, teamMembersRemoveHandler } =
  await import("../../../src/routes/team-members-remove.route.js");
const { teamsLeaveRoute, teamsLeaveHandler } =
  await import("../../../src/routes/teams-leave.route.js");

const TEAM_ID = "22222222-2222-4222-8222-222222222222";
const TARGET_USER_ID = "u_2";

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

const memberTeam = {
  id: TEAM_ID,
  name: "Alpha",
  slug: "alpha",
  onboardingPlan: null,
  onboardingBillingInterval: null,
  previewUsedAt: null,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  deletedAt: null,
  members: [{ role: "member" as const }],
};

function makeApp() {
  const app = new OpenAPIHono<AppEnv>();

  app.use("*", async (c, next) => {
    c.set("user", testUser);
    c.set("session", null);
    await next();
  });

  app.openapi(teamMembersRemoveRoute, teamMembersRemoveHandler);
  app.openapi(teamsLeaveRoute, teamsLeaveHandler);

  app.onError((err, c) => {
    if (err instanceof HTTPException) {
      return c.json({ success: false, message: err.message }, err.status);
    }
    return c.json({ success: false, message: "unknown" }, httpStatus.INTERNAL_SERVER_ERROR);
  });

  return app;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("DELETE /api/teams/:teamId/members/:userId", () => {
  it("returns 403 FORBIDDEN when a plain member tries to remove someone", async () => {
    mockGetMembershipAccess.mockResolvedValue(withPaidAccess(memberTeam));

    const res = await makeApp().request(`/api/teams/${TEAM_ID}/members/${TARGET_USER_ID}`, {
      method: "DELETE",
    });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(mockRemoveMember).not.toHaveBeenCalled();
  });
});

describe("POST /api/teams/:teamId/leave", () => {
  it("returns 404 NOT_FOUND when the caller is not a member", async () => {
    mockGetMembershipAccess.mockResolvedValue(null);

    const res = await makeApp().request(`/api/teams/${TEAM_ID}/leave`, { method: "POST" });

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(mockLeave).not.toHaveBeenCalled();
  });
});
