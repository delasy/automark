import type { OrganizationAccessProjection, OrganizationRole } from "@huglead/db";
import { errors, httpStatus } from "@huglead/shared/constants";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";
import type { OrganizationService } from "../../../src/services/organization.service.js";
import {
  lapsedOrganizationAccess,
  paidOrganizationAccess,
} from "../../helpers/organization-access.js";

const { mockGetMembershipAccess } = vi.hoisted(() => ({
  mockGetMembershipAccess: vi.fn<OrganizationService["getMembershipAccess"]>(),
}));

vi.mock("../../../src/services/index.js", async () => {
  const { actualOrganizationPlanService } = await import("../../helpers/organization-access.js");

  return {
    organizationService: { getMembershipAccess: mockGetMembershipAccess },
    organizationPlanService: await actualOrganizationPlanService(),
  };
});

const { requireOrganizationMembership, requireOrganizationAdmin, requireOrganizationOwner } =
  await import("../../../src/middlewares/organization.middleware.js");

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
  name: "Alpha Organization",
  slug: "alpha",
  onboardingPlan: null,
  onboardingBillingInterval: null,
  logoKey: null,
  previewUsedAt: null,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  deletedAt: null,
};

const paidAccess = paidOrganizationAccess(ORGANIZATION_ID);
const lapsedAccess = lapsedOrganizationAccess(ORGANIZATION_ID);

function membership(role: OrganizationRole, access: OrganizationAccessProjection = paidAccess) {
  return {
    organization: { ...baseOrganization, members: [{ role }] },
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

  app.get("/membership/:organizationId", async (c) => {
    const { organization, viewerRole } = await requireOrganizationMembership(
      c,
      c.req.param("organizationId"),
    );
    return c.json({ organizationId: organization.id, role: viewerRole });
  });

  app.get("/admin/:organizationId", async (c) => {
    const { organization, viewerRole } = await requireOrganizationAdmin(
      c,
      c.req.param("organizationId"),
    );
    return c.json({ organizationId: organization.id, role: viewerRole });
  });

  app.get("/owner/:organizationId", async (c) => {
    const { organization, viewerRole } = await requireOrganizationOwner(
      c,
      c.req.param("organizationId"),
    );
    return c.json({ organizationId: organization.id, role: viewerRole });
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

describe("requireOrganizationMembership", () => {
  it("resolves the viewer's organization by id and attaches their role", async () => {
    mockGetMembershipAccess.mockResolvedValueOnce(membership("member"));

    const res = await makeApp(true).request(`/membership/${ORGANIZATION_ID}`);

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ organizationId: ORGANIZATION_ID, role: "member" });
    expect(mockGetMembershipAccess).toHaveBeenCalledWith(ORGANIZATION_ID, "u_1");
  });

  it("returns 401 UNAUTHORIZED when there is no authenticated user", async () => {
    const res = await makeApp(false).request(`/membership/${ORGANIZATION_ID}`);

    expect(res.status).toBe(httpStatus.UNAUTHORIZED);
    expect(await res.json()).toEqual({ success: false, message: errors.UNAUTHORIZED });
  });

  it("returns 404 NOT_FOUND when the viewer isn't a member of a live organization with that id", async () => {
    mockGetMembershipAccess.mockResolvedValueOnce(null);

    const res = await makeApp(true).request(`/membership/${ORGANIZATION_ID}`);

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(await res.json()).toEqual({ success: false, message: errors.NOT_FOUND });
  });

  it("lets the owner of an organization whose plan has lapsed through", async () => {
    mockGetMembershipAccess.mockResolvedValueOnce(membership("owner", lapsedAccess));

    const res = await makeApp(true).request(`/membership/${ORGANIZATION_ID}`);

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ organizationId: ORGANIZATION_ID, role: "owner" });
  });

  it("refuses a member of an organization whose plan has lapsed with 402 ORGANIZATION_ACCESS_RESTRICTED", async () => {
    mockGetMembershipAccess.mockResolvedValueOnce(membership("member", lapsedAccess));

    const res = await makeApp(true).request(`/membership/${ORGANIZATION_ID}`);

    expect(res.status).toBe(httpStatus.PAYMENT_REQUIRED);
    expect(await res.json()).toEqual({
      success: false,
      message: errors.ORGANIZATION_ACCESS_RESTRICTED,
    });
  });
});

describe("requireOrganizationAdmin", () => {
  it("passes through when the caller is the organization owner", async () => {
    mockGetMembershipAccess.mockResolvedValueOnce(membership("owner"));

    const res = await makeApp(true).request(`/admin/${ORGANIZATION_ID}`);

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ organizationId: ORGANIZATION_ID, role: "owner" });
  });

  it("passes through when the caller is an organization admin", async () => {
    mockGetMembershipAccess.mockResolvedValueOnce(membership("admin"));

    const res = await makeApp(true).request(`/admin/${ORGANIZATION_ID}`);

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ organizationId: ORGANIZATION_ID, role: "admin" });
  });

  it("returns 403 FORBIDDEN when the caller is a plain member", async () => {
    mockGetMembershipAccess.mockResolvedValueOnce(membership("member"));

    const res = await makeApp(true).request(`/admin/${ORGANIZATION_ID}`);

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(await res.json()).toEqual({ success: false, message: errors.FORBIDDEN });
  });
});

describe("requireOrganizationOwner", () => {
  it("passes through when the caller is the organization owner", async () => {
    mockGetMembershipAccess.mockResolvedValueOnce(membership("owner"));

    const res = await makeApp(true).request(`/owner/${ORGANIZATION_ID}`);

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ organizationId: ORGANIZATION_ID, role: "owner" });
  });

  it("returns 403 FORBIDDEN when the caller is a non-owner member", async () => {
    mockGetMembershipAccess.mockResolvedValueOnce(membership("admin"));

    const res = await makeApp(true).request(`/owner/${ORGANIZATION_ID}`);

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(await res.json()).toEqual({ success: false, message: errors.FORBIDDEN });
  });
});
