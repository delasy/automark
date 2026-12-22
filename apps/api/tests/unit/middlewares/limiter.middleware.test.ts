import { httpStatus, time } from "@automark/shared/constants";
import type { MiddlewareHandler } from "hono";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";
import {
  authLimiter,
  ipLimiter,
  userLimiter,
} from "../../../src/middlewares/limiter.middleware.js";

describe("limiter.middleware (E2E=true passthrough)", () => {
  function harness(handler: MiddlewareHandler<AppEnv>): Hono<AppEnv> {
    const app = new Hono<AppEnv>();
    app.use(handler);
    app.get("/", (c) => c.json({ ok: true }));
    return app;
  }

  it("authLimiter passthrough allows sensitive auth endpoints unthrottled under E2E", async () => {
    const app = new Hono();
    app.on(["GET", "POST"], "/api/auth/*", authLimiter(), (c) => c.json({ ok: true }));

    for (let i = 0; i < 20; i++) {
      const res = await app.request("/api/auth/sign-up/email", { method: "POST" });
      expect(res.status).toBe(httpStatus.OK);
    }
  });

  it.each([
    ["ipLimiter", ipLimiter(time.ONE_MINUTE, 1)],
    ["userLimiter", userLimiter(time.ONE_MINUTE, 1)],
  ])("%s passthrough allows hits past its limit without rate-limit headers", async (_, limiter) => {
    const app = harness(limiter);

    for (let i = 0; i < 10; i++) {
      const res = await app.request("/");
      expect(res.status).toBe(httpStatus.OK);
      expect(res.headers.get("RateLimit")).toBeNull();
      expect(res.headers.get("Retry-After")).toBeNull();
    }
  });
});
