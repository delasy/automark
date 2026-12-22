import { e2e, errors, httpStatus } from "@automark/shared/constants";
import { ErrorResponseSchema } from "@automark/shared/dtos";
import type { SeedTeamSubscriptionE2eBody } from "@automark/shared/validators";
import { OpenAPIHono } from "@hono/zod-openapi";
import type { MiddlewareHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";

const h = vi.hoisted(() => ({
  mockEnv: { E2E: true },
  mockDeleteSubscription: vi.fn<(teamId: string) => Promise<void>>(),
  mockCreateSubscription: vi.fn<(data: unknown) => Promise<unknown>>(),
  mockRequireTeamOwner: vi.fn<(c: unknown, teamId: string) => Promise<unknown>>(),
  userLimits: [] as Array<[number, number]>,
}));

vi.mock("../../../src/env.js", () => ({ env: h.mockEnv }));
vi.mock("@automark/db", () => ({
  repositories: {
    teamSubscription: {
      deleteByTeamId: h.mockDeleteSubscription,
      create: h.mockCreateSubscription,
    },
  },
}));
vi.mock("../../../src/middlewares/team.middleware.js", () => ({
  requireTeamOwner: h.mockRequireTeamOwner,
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
const { registerTeamAccessE2eRoute } = await import("../../../src/routes/team-access-e2e.route.js");

const TEAM_ID = "22222222-2222-4222-8222-222222222222";
const FIXTURE_HEADERS = { [e2e.TEAM_FIXTURE_ACCESS_HEADER]: e2e.TEAM_FIXTURE_ACCESS_VALUE };
const PAST_DUE_SEED: SeedTeamSubscriptionE2eBody = { status: "past_due", plan: "team" };

const owner: NonNullable<AppEnv["Variables"]["user"]> = {
  id: "u_owner",
  email: "owner@example.com",
  name: "Owner",
  emailVerified: true,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  image: null,
};

interface GuardedRouteCase {
  segment: string;
  body?: SeedTeamSubscriptionE2eBody;
}

const SEED_ROUTE_CASES: ReadonlyArray<GuardedRouteCase> = [
  { segment: "lapsed" },
  { segment: "subscription", body: PAST_DUE_SEED },
];

function makeApp(user: AppEnv["Variables"]["user"] = owner) {
  const app = new OpenAPIHono<AppEnv>();
  applyErrorHandler(app);
  app.use("*", async (c, next) => {
    c.set("user", user);
    c.set("session", null);
    await next();
  });
  registerTeamAccessE2eRoute(app);
  return app;
}

function put(body?: unknown, headers: Record<string, string> = FIXTURE_HEADERS): RequestInit {
  if (body === undefined) {
    return { method: "PUT", headers };
  }

  return {
    method: "PUT",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  };
}

async function expectError(res: Response, status: number, message: string): Promise<void> {
  expect(res.status).toBe(status);
  expect(ErrorResponseSchema.parse(await res.json())).toEqual({ success: false, message });
}

function expectNothingWritten(): void {
  expect(h.mockDeleteSubscription).not.toHaveBeenCalled();
  expect(h.mockCreateSubscription).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  h.mockEnv.E2E = true;
  h.userLimits.length = 0;
  h.mockRequireTeamOwner.mockResolvedValue({});
  h.mockDeleteSubscription.mockResolvedValue(undefined);
  h.mockCreateSubscription.mockResolvedValue({});
});

describe.each(SEED_ROUTE_CASES)(
  "PUT /api/e2e/teams/:teamId/$segment guards",
  ({ segment, body }) => {
    const path = `/api/e2e/teams/${TEAM_ID}/${segment}`;

    it("answers 401 without a session", async () => {
      await expectError(
        await makeApp(null).request(path, put(body, FIXTURE_HEADERS)),
        401,
        errors.UNAUTHORIZED,
      );
      expectNothingWritten();
    });

    it("answers 403 without the fixture header", async () => {
      await expectError(await makeApp().request(path, put(body, {})), 403, errors.FORBIDDEN);
      expectNothingWritten();
    });

    it("answers 400 for a team id that isn't a uuid", async () => {
      const invalid = `/api/e2e/teams/not-a-uuid/${segment}`;

      await expectError(
        await makeApp().request(invalid, put(body, FIXTURE_HEADERS)),
        400,
        errors.INVALID_DATA,
      );
      expect(h.mockRequireTeamOwner).not.toHaveBeenCalled();
      expectNothingWritten();
    });

    it("changes nothing for a caller who doesn't own the team", async () => {
      h.mockRequireTeamOwner.mockRejectedValueOnce(
        new HTTPException(httpStatus.FORBIDDEN, { message: errors.FORBIDDEN }),
      );

      await expectError(
        await makeApp().request(path, put(body, FIXTURE_HEADERS)),
        403,
        errors.FORBIDDEN,
      );
      expectNothingWritten();
    });
  },
);

describe("PUT /api/e2e/teams/:teamId/subscription body", () => {
  const path = `/api/e2e/teams/${TEAM_ID}/subscription`;

  it.each([
    ["no body", undefined],
    ["a missing plan", { status: "past_due" }],
    ["a status no subscription has", { status: "unpaid", plan: "team" }],
  ])("answers 400 and seeds nothing for %s", async (_label, body) => {
    await expectError(await makeApp().request(path, put(body)), 400, errors.INVALID_DATA);
    expectNothingWritten();
  });
});

describe.each(SEED_ROUTE_CASES)(
  "PUT /api/e2e/teams/:teamId/$segment outside E2E",
  ({ segment, body }) => {
    const path = `/api/e2e/teams/${TEAM_ID}/${segment}`;

    it("isn't served", async () => {
      h.mockEnv.E2E = false;

      const res = await makeApp().request(path, put(body, FIXTURE_HEADERS));

      expect(res.status).toBe(httpStatus.NOT_FOUND);
      expect(h.userLimits).toEqual([]);
      expect(h.mockRequireTeamOwner).not.toHaveBeenCalled();
      expectNothingWritten();
    });
  },
);
