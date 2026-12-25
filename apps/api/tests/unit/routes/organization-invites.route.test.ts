import { OpenAPIHono } from "@hono/zod-openapi";
import type { OrganizationInviteWithInviter } from "@huglead/db";
import { httpStatus } from "@huglead/shared/constants";
import { INVITE_RESEND_THROTTLE_MS, type OrganizationInviteResponse } from "@huglead/shared/dtos";
import { HTTPException } from "hono/http-exception";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";
import type { OrganizationRosterService } from "../../../src/services/organization-roster.service.js";
import type { OrganizationService } from "../../../src/services/organization.service.js";
import { withPaidAccess } from "../../helpers/organization-access.js";

const { mockGetMembershipAccess, mockResend } = vi.hoisted(() => ({
  mockGetMembershipAccess: vi.fn<OrganizationService["getMembershipAccess"]>(),
  mockResend: vi.fn<OrganizationRosterService["resend"]>(),
}));

vi.mock("../../../src/services/index.js", async () => {
  const { actualOrganizationPlanService } = await import("../../helpers/organization-access.js");

  return {
    organizationService: { getMembershipAccess: mockGetMembershipAccess },
    organizationPlanService: await actualOrganizationPlanService(),
    organizationRosterService: { resend: mockResend },
  };
});

const { organizationInvitesResendRoute, organizationInvitesResendHandler } =
  await import("../../../src/routes/organization-invites-resend.route.js");

const ORGANIZATION_ID = "22222222-2222-4222-8222-222222222222";
const INVITE_ID = "33333333-3333-4333-8333-333333333333";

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

const adminOrganization = { ...memberOrganization, members: [{ role: "admin" as const }] };

const resentInvite: OrganizationInviteWithInviter = {
  id: INVITE_ID,
  organizationId: ORGANIZATION_ID,
  email: "bob@example.com",
  role: "member",
  token: "tok-1",
  invitedById: testUser.id,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-02T00:00:00.000Z"),
  lastSentAt: new Date("2026-04-02T00:00:00.000Z"),
  expiresAt: new Date("2026-04-09T00:00:00.000Z"),
  acceptedAt: null,
  invitedBy: { id: testUser.id, name: testUser.name },
};

function makeApp() {
  const app = new OpenAPIHono<AppEnv>();

  app.use("*", async (c, next) => {
    c.set("user", testUser);
    c.set("session", null);
    await next();
  });

  app.openapi(organizationInvitesResendRoute, organizationInvitesResendHandler);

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
  mockGetMembershipAccess.mockResolvedValue(withPaidAccess(memberOrganization));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("POST /api/organizations/:organizationId/invites/:inviteId/resend", () => {
  it("returns the resent invite cooling down until the resend throttle ends", async () => {
    const resendableAt = new Date(resentInvite.lastSentAt.getTime() + INVITE_RESEND_THROTTLE_MS);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(resendableAt.getTime() - 1) });
    mockGetMembershipAccess.mockResolvedValue(withPaidAccess(adminOrganization));
    mockResend.mockResolvedValue(resentInvite);

    const res = await makeApp().request(
      `/api/organizations/${ORGANIZATION_ID}/invites/${INVITE_ID}/resend`,
      {
        method: "POST",
      },
    );

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as OrganizationInviteResponse;
    expect(json.data.resendableAt).toBe(resendableAt.toISOString());
    expect(json.data.canResend).toBe(false);
  });

  it("returns 403 FORBIDDEN when a plain member tries to resend", async () => {
    const res = await makeApp().request(
      `/api/organizations/${ORGANIZATION_ID}/invites/${INVITE_ID}/resend`,
      {
        method: "POST",
      },
    );

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(mockResend).not.toHaveBeenCalled();
  });
});
