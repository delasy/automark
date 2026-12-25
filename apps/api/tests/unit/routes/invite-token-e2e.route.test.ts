import { OpenAPIHono } from "@hono/zod-openapi";
import type { OrganizationInvite, OrganizationInviteRepository } from "@huglead/db";
import { e2e, errors, httpStatus } from "@huglead/shared/constants";
import { ErrorResponseSchema, InviteTokenResponseSchema } from "@huglead/shared/dtos";
import type { MiddlewareHandler } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";

const h = vi.hoisted(() => ({
  mockEnv: { E2E: true },
  mockFindById: vi.fn<OrganizationInviteRepository["findById"]>(),
  userLimits: [] as Array<[number, number]>,
}));

vi.mock("../../../src/env.js", () => ({ env: h.mockEnv }));
vi.mock("@huglead/db", () => ({
  repositories: { organizationInvite: { findById: h.mockFindById } },
}));
vi.mock("../../../src/middlewares/limiter.middleware.js", () => ({
  userLimiter: (windowMs: number, limit: number): MiddlewareHandler => {
    h.userLimits.push([windowMs, limit]);
    return async (_c, next) => {
      await next();
    };
  },
}));

const { applyErrorHandler } = await import("../../../src/lib/error-handler.js");
const { registerInviteTokenE2eRoute } =
  await import("../../../src/routes/invite-token-e2e.route.js");

const INVITE_ID = "33333333-3333-4333-8333-333333333333";
const PATH = `/api/e2e/invites/${INVITE_ID}/token`;
const FIXTURE_HEADERS = {
  [e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER]: e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE,
};

const inviter: NonNullable<AppEnv["Variables"]["user"]> = {
  id: "u_owner",
  email: "owner@example.com",
  name: "Owner",
  emailVerified: true,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  image: null,
};

const pendingInvite: OrganizationInvite = {
  id: INVITE_ID,
  organizationId: "22222222-2222-4222-8222-222222222222",
  email: "colleague@example.com",
  role: "member",
  token: "tok_pending",
  invitedById: inviter.id,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  lastSentAt: new Date("2026-04-01T00:00:00.000Z"),
  expiresAt: new Date("2026-04-08T00:00:00.000Z"),
  acceptedAt: null,
};

function makeApp(user: AppEnv["Variables"]["user"] = inviter) {
  const app = new OpenAPIHono<AppEnv>();
  applyErrorHandler(app);
  app.use("*", async (c, next) => {
    c.set("user", user);
    c.set("session", null);
    await next();
  });
  registerInviteTokenE2eRoute(app);
  return app;
}

async function expectError(res: Response, status: number, message: string): Promise<void> {
  expect(res.status).toBe(status);
  expect(ErrorResponseSchema.parse(await res.json())).toEqual({ success: false, message });
}

beforeEach(() => {
  vi.clearAllMocks();
  h.mockEnv.E2E = true;
  h.userLimits.length = 0;
  h.mockFindById.mockResolvedValue(pendingInvite);
});

describe("GET /api/e2e/invites/:inviteId/token", () => {
  it("hands the inviter the pending invite's token", async () => {
    const res = await makeApp().request(PATH, { headers: FIXTURE_HEADERS });

    expect(res.status).toBe(httpStatus.OK);
    expect(InviteTokenResponseSchema.parse(await res.json())).toEqual({
      success: true,
      data: { token: "tok_pending" },
    });
    expect(h.mockFindById).toHaveBeenCalledWith(INVITE_ID);
  });

  it("answers 401 without a session", async () => {
    const res = await makeApp(null).request(PATH, { headers: FIXTURE_HEADERS });

    await expectError(res, 401, errors.UNAUTHORIZED);
    expect(h.mockFindById).not.toHaveBeenCalled();
  });

  it("answers 403 without the fixture header", async () => {
    const res = await makeApp().request(PATH);

    await expectError(res, 403, errors.FORBIDDEN);
    expect(h.mockFindById).not.toHaveBeenCalled();
  });

  it("answers 400 for an invite id that isn't a uuid", async () => {
    const res = await makeApp().request("/api/e2e/invites/not-a-uuid/token", {
      headers: FIXTURE_HEADERS,
    });

    await expectError(res, 400, errors.INVALID_DATA);
    expect(h.mockFindById).not.toHaveBeenCalled();
  });

  it.each<[string, OrganizationInvite | null]>([
    ["an unknown invite", null],
    [
      "anyone but the member who sent the invite",
      { ...pendingInvite, invitedById: "u_someone_else" },
    ],
    [
      "an invite already accepted",
      { ...pendingInvite, acceptedAt: new Date("2026-04-02T00:00:00.000Z") },
    ],
  ])("answers 404 for %s", async (_label, invite) => {
    h.mockFindById.mockResolvedValueOnce(invite);

    const res = await makeApp().request(PATH, { headers: FIXTURE_HEADERS });

    await expectError(res, 404, errors.NOT_FOUND);
  });

  it("isn't served outside E2E", async () => {
    h.mockEnv.E2E = false;

    const res = await makeApp().request(PATH, { headers: FIXTURE_HEADERS });

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(h.userLimits).toEqual([]);
    expect(h.mockFindById).not.toHaveBeenCalled();
  });
});
