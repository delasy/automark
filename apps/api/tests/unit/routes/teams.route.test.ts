import { OpenAPIHono } from "@hono/zod-openapi";
import { e2e, errors, httpStatus } from "@huglead/shared/constants";
import type {
  ErrorResponse,
  LastTeamResponse,
  TeamListResponse,
  TeamResponse,
} from "@huglead/shared/dtos";
import type { CreateTeamBody, UpdateTeamBody } from "@huglead/shared/validators";
import { HTTPException } from "hono/http-exception";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";
import type { TeamPlanService } from "../../../src/services/team-plan.service.js";
import type { TeamService } from "../../../src/services/team.service.js";
import { withPaidAccess } from "../../helpers/team-access.js";

const {
  mockCreate,
  mockListWithAccessAndLastTeamForUser,
  mockCheckSlugAvailability,
  mockUpdate,
  mockSoftDelete,
  mockResolveLandingTeamWithAccess,
  mockGetMembershipAccess,
  mockGetPlanView,
} = vi.hoisted(() => ({
  mockCreate: vi.fn<TeamService["create"]>(),
  mockListWithAccessAndLastTeamForUser: vi.fn<TeamService["listWithAccessAndLastTeamForUser"]>(),
  mockCheckSlugAvailability: vi.fn<TeamService["checkSlugAvailability"]>(),
  mockUpdate: vi.fn<TeamService["update"]>(),
  mockSoftDelete: vi.fn<TeamService["softDelete"]>(),
  mockResolveLandingTeamWithAccess: vi.fn<TeamService["resolveLandingTeamWithAccess"]>(),
  mockGetMembershipAccess: vi.fn<TeamService["getMembershipAccess"]>(),
  mockGetPlanView: vi.fn<TeamPlanService["getPlanView"]>(),
}));

const mockEnv = vi.hoisted(() => ({ E2E: true }));

vi.mock("../../../src/env.js", () => ({ env: mockEnv }));

vi.mock("../../../src/services/index.js", async () => {
  const { actualTeamPlanService } = await import("../../helpers/team-access.js");

  return {
    teamService: {
      create: mockCreate,
      listWithAccessAndLastTeamForUser: mockListWithAccessAndLastTeamForUser,
      checkSlugAvailability: mockCheckSlugAvailability,
      update: mockUpdate,
      softDelete: mockSoftDelete,
      resolveLandingTeamWithAccess: mockResolveLandingTeamWithAccess,
      getMembershipAccess: mockGetMembershipAccess,
    },
    teamPlanService: Object.assign(await actualTeamPlanService(), {
      getPlanView: mockGetPlanView,
    }),
  };
});

const { teamsCreateRoute, teamsCreateHandler } =
  await import("../../../src/routes/teams-create.route.js");
const { teamsListRoute, teamsListHandler } =
  await import("../../../src/routes/teams-list.route.js");
const { teamsSlugAvailableRoute, teamsSlugAvailableHandler } =
  await import("../../../src/routes/teams-slug-available.route.js");
const { teamsUpdateRoute, teamsUpdateHandler } =
  await import("../../../src/routes/teams-update.route.js");
const { teamsDeleteRoute, teamsDeleteHandler } =
  await import("../../../src/routes/teams-delete.route.js");
const { teamsLastRoute, teamsLastHandler } =
  await import("../../../src/routes/teams-last.route.js");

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
  name: "Alpha",
  slug: "alpha",
  onboardingPlan: null,
  onboardingBillingInterval: null,
  previewUsedAt: null,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  deletedAt: null,
};

const baseTeamWithRole = { ...baseTeam, members: [{ role: "owner" as const }] };
const baseTeamWithAccess = {
  ...baseTeamWithRole,
  subscription: { plan: "team" as const, status: "active" as const },
};

const memberTeamWithRole = { ...baseTeam, members: [{ role: "member" as const }] };

function makeApp(withUser: boolean) {
  const app = new OpenAPIHono<AppEnv>();

  app.use("*", async (c, next) => {
    c.set("user", withUser ? testUser : null);
    c.set("session", null);
    await next();
  });

  app.openapi(teamsCreateRoute, teamsCreateHandler);
  app.openapi(teamsListRoute, teamsListHandler);
  app.openapi(teamsSlugAvailableRoute, teamsSlugAvailableHandler);
  app.openapi(teamsUpdateRoute, teamsUpdateHandler);
  app.openapi(teamsDeleteRoute, teamsDeleteHandler);
  app.openapi(teamsLastRoute, teamsLastHandler);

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
  mockEnv.E2E = true;
  mockGetMembershipAccess.mockResolvedValue(withPaidAccess(baseTeamWithRole));
  mockGetPlanView.mockResolvedValue({
    accessState: "normal",
    status: "active",
    currentPeriodStart: null,
    currentPeriodEnd: null,
    cancelsAt: null,
  });
});

describe("POST /api/teams", () => {
  it.each([
    { e2eEnv: true, header: e2e.TEAM_FIXTURE_ACCESS_VALUE, fixtureSubscription: true },
    { e2eEnv: true, header: "base-team", fixtureSubscription: false },
    { e2eEnv: false, header: e2e.TEAM_FIXTURE_ACCESS_VALUE, fixtureSubscription: false },
  ])(
    "seeds a fixture subscription only for the exact E2E fixture header value in E2E ($header, E2E=$e2eEnv)",
    async ({ e2eEnv, header, fixtureSubscription }) => {
      mockEnv.E2E = e2eEnv;
      mockCreate.mockResolvedValueOnce(baseTeam);

      const body: CreateTeamBody = { name: "Alpha", slug: "alpha" };
      const res = await makeApp(true).request("/api/teams", {
        method: "POST",
        headers: { "content-type": "application/json", [e2e.TEAM_FIXTURE_ACCESS_HEADER]: header },
        body: JSON.stringify(body),
      });

      expect(res.status).toBe(httpStatus.CREATED);
      const json = (await res.json()) as TeamResponse;
      expect(json.data.accessState).toBe(fixtureSubscription ? "normal" : "restricted");
      expect(json.data.onboardingRequired).toBe(!fixtureSubscription);
      expect(mockCreate).toHaveBeenCalledWith("u_1", "Alpha", "alpha", { fixtureSubscription });
    },
  );
});

describe("GET /api/teams", () => {
  it("requires onboarding only for an owner whose team has never selected a plan", async () => {
    mockListWithAccessAndLastTeamForUser.mockResolvedValueOnce({
      lastTeam: null,
      teams: [
        { ...baseTeamWithRole, subscription: null },
        { ...baseTeamWithRole, subscription: { plan: "team", status: "canceled" } },
        { ...memberTeamWithRole, subscription: null },
      ],
    });

    const res = await makeApp(true).request("/api/teams");

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as TeamListResponse;
    expect(json.data.map((team) => team.onboardingRequired)).toEqual([true, false, false]);
  });

  it("gives each team its access state from the subscription status", async () => {
    mockListWithAccessAndLastTeamForUser.mockResolvedValueOnce({
      lastTeam: null,
      teams: [
        { ...memberTeamWithRole, subscription: { plan: "team", status: "past_due" } },
        { ...memberTeamWithRole, subscription: { plan: "team", status: "paused" } },
      ],
    });

    const res = await makeApp(true).request("/api/teams");

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as TeamListResponse;
    expect(json.data.map((team) => team.accessState)).toEqual(["normal", "restricted"]);
  });

  it("returns 500 when a returned team is missing its membership row", async () => {
    mockListWithAccessAndLastTeamForUser.mockResolvedValueOnce({
      lastTeam: null,
      teams: [{ ...baseTeamWithAccess, members: [] }],
    });

    const res = await makeApp(true).request("/api/teams");

    expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    const json = (await res.json()) as ErrorResponse;
    expect(json.message).toBe(errors.INTERNAL_SERVER_ERROR);
  });
});

describe("GET /api/teams/slug-available", () => {
  it("returns 401 UNAUTHORIZED when there is no session", async () => {
    const res = await makeApp(false).request("/api/teams/slug-available?slug=alpha");

    expect(res.status).toBe(httpStatus.UNAUTHORIZED);
    expect(mockCheckSlugAvailability).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/teams/:teamId", () => {
  it("keeps onboarding required after updating an owner team with no subscription", async () => {
    mockUpdate.mockResolvedValueOnce({ ...baseTeam, name: "Renamed" });
    mockGetPlanView.mockResolvedValueOnce({
      accessState: "restricted",
      status: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      cancelsAt: null,
    });

    const res = await makeApp(true).request(`/api/teams/${TEAM_ID}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Renamed" } satisfies UpdateTeamBody),
    });

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as TeamResponse;
    expect(json.data.onboardingRequired).toBe(true);
  });
});

describe("DELETE /api/teams/:teamId", () => {
  it("returns 401 UNAUTHORIZED when there is no session", async () => {
    const res = await makeApp(false).request(`/api/teams/${TEAM_ID}`, { method: "DELETE" });

    expect(res.status).toBe(httpStatus.UNAUTHORIZED);
    expect(mockSoftDelete).not.toHaveBeenCalled();
  });
});

describe("GET /api/teams/last", () => {
  it("answers the landing team with the viewer's role and access state", async () => {
    mockResolveLandingTeamWithAccess.mockResolvedValueOnce({
      ...memberTeamWithRole,
      subscription: { plan: "team", status: "active" },
    });

    const res = await makeApp(true).request("/api/teams/last");

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as LastTeamResponse;
    expect(json.data.team).toMatchObject({
      id: TEAM_ID,
      viewerRole: "member",
      accessState: "normal",
      onboardingRequired: false,
    });
  });

  it("answers no team when the user has none", async () => {
    mockResolveLandingTeamWithAccess.mockResolvedValueOnce(null);

    const res = await makeApp(true).request("/api/teams/last");

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as LastTeamResponse;
    expect(json.data.team).toBeNull();
  });

  it("returns 500 when the resolved team is missing its membership row", async () => {
    mockResolveLandingTeamWithAccess.mockResolvedValueOnce({
      ...baseTeamWithAccess,
      members: [],
    });

    const res = await makeApp(true).request("/api/teams/last");

    expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    const json = (await res.json()) as ErrorResponse;
    expect(json.message).toBe(errors.INTERNAL_SERVER_ERROR);
  });
});
