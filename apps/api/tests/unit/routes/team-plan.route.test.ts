import { httpStatus } from "@automark/shared/constants";
import type { SelfServePlanPricesDto } from "@automark/shared/dtos";
import { OpenAPIHono } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import type { AppEnv } from "../../../src/lib/factory.js";
import {
  makeTeamPlanCheckoutHandler,
  teamPlanCheckoutRoute,
  type TeamPlanRouteDeps,
} from "../../../src/routes/team-plan.route.js";
import type { TeamService } from "../../../src/services/team.service.js";
import { withPaidAccess } from "../../helpers/team-access.js";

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

const TEAM_ID = "22222222-2222-4222-8222-222222222222";

const testUser = {
  id: "u_1",
  email: "owner@example.com",
  name: "Owner",
  emailVerified: true,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  image: null,
  lastTeamId: null,
};

const ownerTeam = {
  id: TEAM_ID,
  name: "Alpha",
  slug: "alpha",
  onboardingPlan: null,
  onboardingBillingInterval: null,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  deletedAt: null,
  members: [{ role: "owner" as const }],
};

function makeDeps(): TeamPlanRouteDeps & {
  teamPlanBillingService: ReturnType<typeof mockDeep<TeamPlanRouteDeps["teamPlanBillingService"]>>;
} {
  return {
    teamPlanService: mockDeep<TeamPlanRouteDeps["teamPlanService"]>(),
    teamPlanBillingService: mockDeep<TeamPlanRouteDeps["teamPlanBillingService"]>(),
    getPlanPrices: vi.fn<() => Promise<SelfServePlanPricesDto>>(),
  };
}

function makeApp(deps: TeamPlanRouteDeps) {
  const app = new OpenAPIHono<AppEnv>();

  app.use("*", async (c, next) => {
    c.set("user", testUser);
    c.set("session", null);
    await next();
  });

  app.openapi(teamPlanCheckoutRoute, makeTeamPlanCheckoutHandler(deps));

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
  mockGetMembershipAccess.mockResolvedValue(withPaidAccess(ownerTeam));
});

describe("POST /api/teams/:teamId/subscription/checkout", () => {
  it("returns 400 for a plan that is not self-serve", async () => {
    const deps = makeDeps();

    const res = await makeApp(deps).request(`/api/teams/${TEAM_ID}/subscription/checkout`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ plan: "enterprise", interval: "month" }),
    });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(deps.teamPlanBillingService.createCheckout).not.toHaveBeenCalled();
  });
});
