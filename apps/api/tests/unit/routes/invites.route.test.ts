import { OpenAPIHono } from "@hono/zod-openapi";
import { httpStatus } from "@huglead/shared/constants";
import type { OrganizationInvitePreviewResponse } from "@huglead/shared/dtos";
import { HTTPException } from "hono/http-exception";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";
import type { OrganizationRosterService } from "../../../src/services/organization-roster.service.js";

const { mockPreview } = vi.hoisted(() => ({
  mockPreview: vi.fn<OrganizationRosterService["preview"]>(),
}));

vi.mock("../../../src/services/index.js", () => ({
  organizationRosterService: { preview: mockPreview },
}));

const { invitesPreviewRoute, invitesPreviewHandler } =
  await import("../../../src/routes/invites-preview.route.js");

const TOKEN = "tok_secret_value";

const previewRow = {
  id: "ti_1",
  organizationId: "t_1",
  email: "invitee@example.com",
  role: "member" as const,
  token: TOKEN,
  invitedById: "u_1",
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  lastSentAt: new Date("2026-04-01T00:00:00.000Z"),
  expiresAt: new Date("2099-01-01T00:00:00.000Z"),
  acceptedAt: null,
  invitedBy: { name: "Alice" },
  organization: { name: "Alpha" },
};

function makeApp() {
  const app = new OpenAPIHono<AppEnv>();

  app.use("*", async (c, next) => {
    c.set("user", null);
    c.set("session", null);
    await next();
  });

  app.openapi(invitesPreviewRoute, invitesPreviewHandler);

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

describe("GET /api/invites/:token", () => {
  it("reports an expired and already-accepted invite", async () => {
    mockPreview.mockResolvedValueOnce({
      ...previewRow,
      expiresAt: new Date("2020-01-01T00:00:00.000Z"),
      acceptedAt: new Date("2020-01-02T00:00:00.000Z"),
    });

    const res = await makeApp().request(`/api/invites/${TOKEN}`);

    expect(res.status).toBe(httpStatus.OK);
    const json = (await res.json()) as OrganizationInvitePreviewResponse;
    expect(json.data.expired).toBe(true);
    expect(json.data.alreadyAccepted).toBe(true);
  });
});
