import { OpenAPIHono } from "@hono/zod-openapi";
import { e2e, errors, httpStatus } from "@huglead/shared/constants";
import type {
  ErrorResponse,
  LastOrganizationResponse,
  OrganizationListResponse,
  OrganizationResponse,
} from "@huglead/shared/dtos";
import type { CreateOrganizationBody, UpdateOrganizationBody } from "@huglead/shared/validators";
import { HTTPException } from "hono/http-exception";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";
import type { OrganizationPlanService } from "../../../src/services/organization-plan.service.js";
import type { OrganizationService } from "../../../src/services/organization.service.js";
import { withPaidAccess } from "../../helpers/organization-access.js";

const {
  mockCreate,
  mockListWithAccessAndLastOrganizationForUser,
  mockCheckSlugAvailability,
  mockUpdate,
  mockSoftDelete,
  mockResolveLandingOrganizationWithAccess,
  mockGetMembershipAccess,
  mockGetPlanView,
} = vi.hoisted(() => ({
  mockCreate: vi.fn<OrganizationService["create"]>(),
  mockListWithAccessAndLastOrganizationForUser:
    vi.fn<OrganizationService["listWithAccessAndLastOrganizationForUser"]>(),
  mockCheckSlugAvailability: vi.fn<OrganizationService["checkSlugAvailability"]>(),
  mockUpdate: vi.fn<OrganizationService["update"]>(),
  mockSoftDelete: vi.fn<OrganizationService["softDelete"]>(),
  mockResolveLandingOrganizationWithAccess:
    vi.fn<OrganizationService["resolveLandingOrganizationWithAccess"]>(),
  mockGetMembershipAccess: vi.fn<OrganizationService["getMembershipAccess"]>(),
  mockGetPlanView: vi.fn<OrganizationPlanService["getPlanView"]>(),
}));

const mockEnv = vi.hoisted(() => ({ E2E: true }));

vi.mock("../../../src/env.js", () => ({ env: mockEnv }));

vi.mock("../../../src/services/index.js", async () => {
  const { actualOrganizationPlanService } = await import("../../helpers/organization-access.js");

  return {
    organizationService: {
      create: mockCreate,
      listWithAccessAndLastOrganizationForUser: mockListWithAccessAndLastOrganizationForUser,
      checkSlugAvailability: mockCheckSlugAvailability,
      update: mockUpdate,
      softDelete: mockSoftDelete,
      resolveLandingOrganizationWithAccess: mockResolveLandingOrganizationWithAccess,
      getMembershipAccess: mockGetMembershipAccess,
    },
    organizationPlanService: Object.assign(await actualOrganizationPlanService(), {
      getPlanView: mockGetPlanView,
    }),
  };
});

const { organizationsCreateRoute, organizationsCreateHandler } =
  await import("../../../src/routes/organizations-create.route.js");
const { organizationsListRoute, organizationsListHandler } =
  await import("../../../src/routes/organizations-list.route.js");
const { organizationsSlugAvailableRoute, organizationsSlugAvailableHandler } =
  await import("../../../src/routes/organizations-slug-available.route.js");
const { organizationsUpdateRoute, organizationsUpdateHandler } =
  await import("../../../src/routes/organizations-update.route.js");
const { organizationsDeleteRoute, organizationsDeleteHandler } =
  await import("../../../src/routes/organizations-delete.route.js");
const { organizationsLastRoute, organizationsLastHandler } =
  await import("../../../src/routes/organizations-last.route.js");

const ORGANIZATION_ID = "22222222-2222-4222-8222-222222222222";

const testUser = {
  id: "u_1",
  email: "alice@example.com",
  name: "Alice",
  emailVerified: true,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  image: null,
  lastOrganizationId: null,
};

const baseOrganization = {
  id: ORGANIZATION_ID,
  name: "Alpha",
  slug: "alpha",
  onboardingPlan: null,
  onboardingBillingInterval: null,
  logoKey: null,
  previewUsedAt: null,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  deletedAt: null,
};

const baseOrganizationWithRole = { ...baseOrganization, members: [{ role: "owner" as const }] };
const baseOrganizationWithAccess = {
  ...baseOrganizationWithRole,
  subscription: { plan: "organization" as const, status: "active" as const },
};

const memberOrganizationWithRole = { ...baseOrganization, members: [{ role: "member" as const }] };

function makeApp(withUser: boolean) {
  const app = new OpenAPIHono<AppEnv>();

  app.use("*", async (c, next) => {
    c.set("user", withUser ? testUser : null);
    c.set("session", null);
    await next();
  });

  app.openapi(organizationsCreateRoute, organizationsCreateHandler);
  app.openapi(organizationsListRoute, organizationsListHandler);
  app.openapi(organizationsSlugAvailableRoute, organizationsSlugAvailableHandler);
  app.openapi(organizationsUpdateRoute, organizationsUpdateHandler);
  app.openapi(organizationsDeleteRoute, organizationsDeleteHandler);
  app.openapi(organizationsLastRoute, organizationsLastHandler);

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
  mockGetMembershipAccess.mockResolvedValue(withPaidAccess(baseOrganizationWithRole));
  mockGetPlanView.mockResolvedValue({
    accessState: "normal",
    status: "active",
    currentPeriodStart: null,
    currentPeriodEnd: null,
    cancelsAt: null,
  });
});

describe("POST /api/organizations", () => {
  it.each([
    { e2eEnv: true, header: e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE, fixtureSubscription: true },
    { e2eEnv: true, header: "base-organization", fixtureSubscription: false },
    { e2eEnv: false, header: e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE, fixtureSubscription: false },
  ])(
    "seeds a fixture subscription only for the exact E2E fixture header value in E2E ($header, E2E=$e2eEnv)",
    async ({ e2eEnv, header, fixtureSubscription }) => {
      mockEnv.E2E = e2eEnv;
      mockCreate.mockResolvedValueOnce(baseOrganization);

      const body: CreateOrganizationBody = { name: "Alpha", slug: "alpha" };
      const res = await makeApp(true).request("/api/organizations", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          [e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER]: header,
        },
        body: JSON.stringify(body),
      });

      expect(res.status).toBe(httpStatus.CREATED);
      const json = (await res.json()) as OrganizationResponse;
      expect(json.data.accessState).toBe(fixtureSubscription ? "normal" : "restricted");
      expect(json.data.onboardingRequired).toBe(!fixtureSubscription);
      expect(mockCreate).toHaveBeenCalledWith("u_1", "Alpha", "alpha", { fixtureSubscription });
    },
  );
});

describe("GET /api/organizations", () => {
  it("requires onboarding only for an owner whose organization has never selected a plan", async () => {
    mockListWithAccessAndLastOrganizationForUser.mockResolvedValueOnce({
      lastOrganization: null,
      organizations: [
        { ...baseOrganizationWithRole, subscription: null },
        { ...baseOrganizationWithRole, subscription: { plan: "organization", status: "canceled" } },
        { ...memberOrganizationWithRole, subscription: null },
      ],
    });

    const res = await makeApp(true).request("/api/organizations");

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as OrganizationListResponse;
    expect(json.data.map((organization) => organization.onboardingRequired)).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("gives each organization its access state from the subscription status", async () => {
    mockListWithAccessAndLastOrganizationForUser.mockResolvedValueOnce({
      lastOrganization: null,
      organizations: [
        {
          ...memberOrganizationWithRole,
          subscription: { plan: "organization", status: "past_due" },
        },
        { ...memberOrganizationWithRole, subscription: { plan: "organization", status: "paused" } },
      ],
    });

    const res = await makeApp(true).request("/api/organizations");

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as OrganizationListResponse;
    expect(json.data.map((organization) => organization.accessState)).toEqual([
      "normal",
      "restricted",
    ]);
  });

  it("returns 500 when a returned organization is missing its membership row", async () => {
    mockListWithAccessAndLastOrganizationForUser.mockResolvedValueOnce({
      lastOrganization: null,
      organizations: [{ ...baseOrganizationWithAccess, members: [] }],
    });

    const res = await makeApp(true).request("/api/organizations");

    expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    const json = (await res.json()) as ErrorResponse;
    expect(json.message).toBe(errors.INTERNAL_SERVER_ERROR);
  });
});

describe("GET /api/organizations/slug-available", () => {
  it("returns 401 UNAUTHORIZED when there is no session", async () => {
    const res = await makeApp(false).request("/api/organizations/slug-available?slug=alpha");

    expect(res.status).toBe(httpStatus.UNAUTHORIZED);
    expect(mockCheckSlugAvailability).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/organizations/:organizationId", () => {
  it("keeps onboarding required after updating an owner organization with no subscription", async () => {
    mockUpdate.mockResolvedValueOnce({ ...baseOrganization, name: "Renamed" });
    mockGetPlanView.mockResolvedValueOnce({
      accessState: "restricted",
      status: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      cancelsAt: null,
    });

    const res = await makeApp(true).request(`/api/organizations/${ORGANIZATION_ID}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Renamed" } satisfies UpdateOrganizationBody),
    });

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as OrganizationResponse;
    expect(json.data.onboardingRequired).toBe(true);
  });
});

describe("DELETE /api/organizations/:organizationId", () => {
  it("returns 401 UNAUTHORIZED when there is no session", async () => {
    const res = await makeApp(false).request(`/api/organizations/${ORGANIZATION_ID}`, {
      method: "DELETE",
    });

    expect(res.status).toBe(httpStatus.UNAUTHORIZED);
    expect(mockSoftDelete).not.toHaveBeenCalled();
  });
});

describe("GET /api/organizations/last", () => {
  it("answers the landing organization with the viewer's role and access state", async () => {
    mockResolveLandingOrganizationWithAccess.mockResolvedValueOnce({
      ...memberOrganizationWithRole,
      subscription: { plan: "organization", status: "active" },
    });

    const res = await makeApp(true).request("/api/organizations/last");

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as LastOrganizationResponse;
    expect(json.data.organization).toMatchObject({
      id: ORGANIZATION_ID,
      viewerRole: "member",
      accessState: "normal",
      onboardingRequired: false,
    });
  });

  it("answers no organization when the user has none", async () => {
    mockResolveLandingOrganizationWithAccess.mockResolvedValueOnce(null);

    const res = await makeApp(true).request("/api/organizations/last");

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as LastOrganizationResponse;
    expect(json.data.organization).toBeNull();
  });

  it("returns 500 when the resolved organization is missing its membership row", async () => {
    mockResolveLandingOrganizationWithAccess.mockResolvedValueOnce({
      ...baseOrganizationWithAccess,
      members: [],
    });

    const res = await makeApp(true).request("/api/organizations/last");

    expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    const json = (await res.json()) as ErrorResponse;
    expect(json.message).toBe(errors.INTERNAL_SERVER_ERROR);
  });
});
