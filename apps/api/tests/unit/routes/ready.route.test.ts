import { errors, httpStatus } from "@automark/shared/constants";
import type { ErrorResponse } from "@automark/shared/dtos";
import { OpenAPIHono } from "@hono/zod-openapi";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";
import type { ReadinessResult } from "../../../src/services/health.service.js";

const { mockCheckReadiness } = vi.hoisted(() => ({
  mockCheckReadiness: vi.fn<() => Promise<ReadinessResult>>(),
}));

vi.mock("../../../src/services/health.service.js", () => ({
  HealthService: class {
    checkReadiness = mockCheckReadiness;
  },
}));

const { readyRoute, readyHandler } = await import("../../../src/routes/ready.route.js");

function makeApp() {
  const app = new OpenAPIHono<AppEnv>();
  app.use("*", async (c, next) => {
    c.set("user", null);
    c.set("session", null);
    await next();
  });
  app.openapi(readyRoute, readyHandler);
  return app;
}

beforeEach(() => {
  mockCheckReadiness.mockReset();
});

describe("GET /api/ready", () => {
  it("returns 503 SERVICE_UNAVAILABLE when the database is unreachable", async () => {
    mockCheckReadiness.mockResolvedValueOnce({ database: false });

    const res = await makeApp().request("/api/ready");

    expect(res.status).toBe(httpStatus.SERVICE_UNAVAILABLE);
    expect((await res.json()) as ErrorResponse).toEqual({
      success: false,
      message: errors.SERVICE_UNAVAILABLE,
    });
  });
});
