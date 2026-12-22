import { httpStatus } from "@automark/shared/constants";
import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";
import {
  accountPasswordSetRoute,
  makeAccountPasswordSetHandler,
} from "../../../src/routes/account-password.route.js";
import type { AccountService } from "../../../src/services/account.service.js";

const testUser = {
  id: "u_1",
  email: "alice@example.com",
  name: "Alice",
  emailVerified: true,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  image: null,
};

describe("POST /api/account/password/set", () => {
  it("returns 400 when the new password is too short", async () => {
    const accountService = { setPassword: vi.fn<AccountService["setPassword"]>() };
    const app = new OpenAPIHono<AppEnv>();
    app.use("*", async (c, next) => {
      c.set("user", testUser);
      c.set("session", null);
      await next();
    });
    app.openapi(accountPasswordSetRoute, makeAccountPasswordSetHandler({ accountService }));

    const res = await app.request("/api/account/password/set", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ newPassword: "short", confirmPassword: "short" }),
    });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(accountService.setPassword).not.toHaveBeenCalled();
  });
});
