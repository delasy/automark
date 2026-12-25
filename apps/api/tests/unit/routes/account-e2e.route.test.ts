import { OpenAPIHono } from "@hono/zod-openapi";
import { e2e, errors, httpStatus } from "@huglead/shared/constants";
import { ErrorResponseSchema } from "@huglead/shared/dtos";
import type { MiddlewareHandler } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";

const h = vi.hoisted(() => ({
  mockEnv: { E2E: true },
  mockLinkWithoutTokens: vi.fn<(link: unknown) => Promise<unknown>>(),
  mockDeleteForUserByProvider: vi.fn<(userId: string, providerId: string) => Promise<number>>(),
  userLimits: [] as Array<[number, number]>,
}));

vi.mock("../../../src/env.js", () => ({ env: h.mockEnv }));
vi.mock("@huglead/db", () => ({
  repositories: {
    account: {
      linkWithoutTokens: h.mockLinkWithoutTokens,
      deleteForUserByProvider: h.mockDeleteForUserByProvider,
    },
  },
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
const { registerAccountE2eRoutes } = await import("../../../src/routes/account-e2e.route.js");

const FIXTURE_HEADERS = {
  [e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER]: e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE,
};

const caller: NonNullable<AppEnv["Variables"]["user"]> = {
  id: "u_caller",
  email: "caller@example.com",
  name: "Caller",
  emailVerified: true,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  image: null,
};

interface SeamRouteCase {
  method: "PUT" | "DELETE";
  path: string;
}

const ROUTE_CASES: ReadonlyArray<SeamRouteCase> = [
  { method: "PUT", path: "/api/e2e/users/me/google-account" },
  { method: "DELETE", path: "/api/e2e/users/me/password" },
];

function makeApp(user: AppEnv["Variables"]["user"] = caller) {
  const app = new OpenAPIHono<AppEnv>();
  applyErrorHandler(app);
  app.use("*", async (c, next) => {
    c.set("user", user);
    c.set("session", null);
    await next();
  });
  registerAccountE2eRoutes(app);
  return app;
}

async function expectError(res: Response, status: number, message: string): Promise<void> {
  expect(res.status).toBe(status);
  expect(ErrorResponseSchema.parse(await res.json())).toEqual({ success: false, message });
}

function expectNothingWritten(): void {
  expect(h.mockLinkWithoutTokens).not.toHaveBeenCalled();
  expect(h.mockDeleteForUserByProvider).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  h.mockEnv.E2E = true;
  h.userLimits.length = 0;
});

describe.each(ROUTE_CASES)("$method $path guards", ({ method, path }) => {
  it("answers 401 without a session", async () => {
    const res = await makeApp(null).request(path, { method, headers: FIXTURE_HEADERS });

    await expectError(res, httpStatus.UNAUTHORIZED, errors.UNAUTHORIZED);
    expectNothingWritten();
  });

  it("answers 403 without the fixture header", async () => {
    const res = await makeApp().request(path, { method });

    await expectError(res, httpStatus.FORBIDDEN, errors.FORBIDDEN);
    expectNothingWritten();
  });

  it("isn't served outside E2E", async () => {
    h.mockEnv.E2E = false;

    const res = await makeApp().request(path, { method, headers: FIXTURE_HEADERS });

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(h.userLimits).toEqual([]);
    expectNothingWritten();
  });
});
