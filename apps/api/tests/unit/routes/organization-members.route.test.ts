import { OpenAPIHono } from "@hono/zod-openapi";
import { httpStatus } from "@huglead/shared/constants";
import { HTTPException } from "hono/http-exception";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";
import type { OrganizationRosterService } from "../../../src/services/organization-roster.service.js";
import type { OrganizationService } from "../../../src/services/organization.service.js";
import { withPaidAccess } from "../../helpers/organization-access.js";

const { mockGetMembershipAccess, mockRemoveMember, mockLeave } = vi.hoisted(() => ({
  mockGetMembershipAccess: vi.fn<OrganizationService["getMembershipAccess"]>(),
  mockRemoveMember: vi.fn<OrganizationRosterService["removeMember"]>(),
  mockLeave: vi.fn<OrganizationRosterService["leave"]>(),
}));

vi.mock("../../../src/services/index.js", async () => {
  const { actualOrganizationPlanService } = await import("../../helpers/organization-access.js");

  return {
    organizationService: { getMembershipAccess: mockGetMembershipAccess },
    organizationPlanService: await actualOrganizationPlanService(),
    organizationRosterService: { removeMember: mockRemoveMember, leave: mockLeave },
  };
});

const { organizationMembersRemoveRoute, organizationMembersRemoveHandler } =
  await import("../../../src/routes/organization-members-remove.route.js");
const { organizationsLeaveRoute, organizationsLeaveHandler } =
  await import("../../../src/routes/organizations-leave.route.js");

const ORGANIZATION_ID = "22222222-2222-4222-8222-222222222222";
const TARGET_USER_ID = "u_2";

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

const memberOrganization = {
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
  members: [{ role: "member" as const }],
};

function makeApp() {
  const app = new OpenAPIHono<AppEnv>();

  app.use("*", async (c, next) => {
    c.set("user", testUser);
    c.set("session", null);
    await next();
  });

  app.openapi(organizationMembersRemoveRoute, organizationMembersRemoveHandler);
  app.openapi(organizationsLeaveRoute, organizationsLeaveHandler);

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

describe("DELETE /api/organizations/:organizationId/members/:userId", () => {
  it("returns 403 FORBIDDEN when a plain member tries to remove someone", async () => {
    mockGetMembershipAccess.mockResolvedValue(withPaidAccess(memberOrganization));

    const res = await makeApp().request(
      `/api/organizations/${ORGANIZATION_ID}/members/${TARGET_USER_ID}`,
      {
        method: "DELETE",
      },
    );

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(mockRemoveMember).not.toHaveBeenCalled();
  });
});

describe("POST /api/organizations/:organizationId/leave", () => {
  it("returns 404 NOT_FOUND when the caller is not a member", async () => {
    mockGetMembershipAccess.mockResolvedValue(null);

    const res = await makeApp().request(`/api/organizations/${ORGANIZATION_ID}/leave`, {
      method: "POST",
    });

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(mockLeave).not.toHaveBeenCalled();
  });
});
