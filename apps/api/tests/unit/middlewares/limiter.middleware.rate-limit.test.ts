import { errors, httpStatus, storageKeys, time } from "@huglead/shared/constants";
import type { Context, MiddlewareHandler } from "hono";
import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { rateLimiter as rateLimiterConstants } from "../../../src/constants/rate-limiter.constant.js";
import type { AppEnv } from "../../../src/lib/factory.js";
import { env, rateLimitCalls, resetCloudflareFakes } from "../../helpers/cloudflare-workers.js";

vi.mock("../../../src/env.js", () => ({
  env: {
    E2E: false,
    NODE_ENV: "test",
  },
}));

const { counters, storeState, FakeStore, mockCaptureException } = vi.hoisted(() => {
  const counters = new Map<string, { hits: number; resetAt: number }>();
  const storeState = { failMode: false };
  return {
    counters,
    storeState,
    mockCaptureException: vi.fn(),
    FakeStore: class {
      private windowMs = 60_000;

      public init(options: { windowMs: number }): void {
        this.windowMs = options.windowMs;
      }

      public async increment(key: string): Promise<{ resetTime: Date; totalHits: number }> {
        if (storeState.failMode) {
          throw new Error("rate limiter object unreachable");
        }

        const now = Date.now();
        const existing = counters.get(key);

        if (!existing || existing.resetAt <= now) {
          const fresh = { hits: 1, resetAt: now + this.windowMs };
          counters.set(key, fresh);
          return { resetTime: new Date(fresh.resetAt), totalHits: 1 };
        }

        existing.hits += 1;
        return { resetTime: new Date(existing.resetAt), totalHits: existing.hits };
      }
    },
  };
});

vi.mock("../../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/lib/error-reporting.js")>()),
  reportError: mockCaptureException,
}));

vi.mock("../../../src/lib/rate-limit-store.js", () => ({
  DurableObjectRateLimitStore: FakeStore,
}));

const { authLimiter, ipLimiter, userLimiter } =
  await import("../../../src/middlewares/limiter.middleware.js");

function makeAuthApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.on(["GET", "POST"], ["/api/auth/*", "/api/login-method"], authLimiter(), (c) =>
    c.json({ ok: true }),
  );
  return app;
}

async function hammerAuth(
  app: Hono<AppEnv>,
  path: string,
  ip: string,
  times: number,
): Promise<number[]> {
  const statuses: number[] = [];

  for (let i = 0; i < times; i++) {
    const res = await app.request(path, { method: "POST", headers: { "CF-Connecting-IP": ip } });
    statuses.push(res.status);
  }

  return statuses;
}

function makeApp(handler: MiddlewareHandler<AppEnv>): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use("*", async (c, next) => {
    const uid = c.req.header("x-user-id");

    if (uid) {
      c.set("user", {
        id: uid,
        email: "",
        name: "",
        emailVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
        image: null,
      });
    } else {
      c.set("user", null);
    }

    c.set("session", null);
    await next();
  });

  app.use(handler);
  app.get("/", (c) => c.json({ ok: true }));

  return app;
}

const LIMIT = 10;
const D = storageKeys.rateLimitKeyDelimiter;
const UNKNOWN_IP_KEY = `${rateLimiterConstants.UNKNOWN_CLIENT_IP}${D}GET /*`;

async function exhaust(
  app: Hono<AppEnv>,
  headers: Record<string, string>,
  path = "/",
): Promise<void> {
  for (let i = 0; i < LIMIT; i++) {
    const res = await app.request(path, { headers });

    if (res.status !== httpStatus.OK) {
      throw new Error(`request ${String(i + 1)} of ${String(LIMIT)} was refused`);
    }
  }
}

describe("limiter.middleware (E2E=false rate limiting)", () => {
  beforeEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    resetCloudflareFakes();
    counters.clear();
    storeState.failMode = false;
    mockCaptureException.mockReset();
  });

  it("blocks requests over the limit with TOO_MANY_REQUESTS", async () => {
    const app = makeApp(ipLimiter(60_000, LIMIT));

    await exhaust(app, {});
    const blocked = await app.request("/");

    expect(blocked.status).toBe(httpStatus.TOO_MANY_REQUESTS);
    expect(await blocked.json()).toEqual({ success: false, message: errors.TOO_MANY_REQUESTS });
  });

  it("ipLimiter keys by the connecting IP", async () => {
    const app = makeApp(ipLimiter(60_000, LIMIT));

    await exhaust(app, { "CF-Connecting-IP": "1.2.3.4" });
    const blocked = await app.request("/", { headers: { "CF-Connecting-IP": "1.2.3.4" } });
    const otherOk = await app.request("/", { headers: { "CF-Connecting-IP": "9.9.9.9" } });

    expect(blocked.status).toBe(httpStatus.TOO_MANY_REQUESTS);
    expect(otherOk.status).toBe(httpStatus.OK);
  });

  it("userLimiter keys by c.var.user.id when present", async () => {
    const app = makeApp(userLimiter(60_000, LIMIT));

    await exhaust(app, { "CF-Connecting-IP": "1.1.1.1", "X-User-Id": "alice" });
    const b = await app.request("/", {
      headers: { "CF-Connecting-IP": "2.2.2.2", "X-User-Id": "alice" },
    });
    const c = await app.request("/", {
      headers: { "CF-Connecting-IP": "2.2.2.2", "X-User-Id": "bob" },
    });

    expect(b.status).toBe(httpStatus.TOO_MANY_REQUESTS);
    expect(c.status).toBe(httpStatus.OK);
  });

  it("userLimiter falls back to IP for anonymous requests", async () => {
    const app = makeApp(userLimiter(60_000, LIMIT));

    await exhaust(app, { "CF-Connecting-IP": "5.5.5.5" });
    const b = await app.request("/", { headers: { "CF-Connecting-IP": "5.5.5.5" } });

    expect(b.status).toBe(httpStatus.TOO_MANY_REQUESTS);
  });

  it("fails open (allows the request) and reports to error tracking when the rate-limit store errors", async () => {
    storeState.failMode = true;
    const app = makeApp(ipLimiter(time.FIFTEEN_MINUTES, 1));

    const res = await app.request("/");

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ ok: true });
    expect(mockCaptureException).toHaveBeenCalledWith(expect.any(Error), {
      extra: { stage: "rate-limiter-store" },
    });
  });

  it("fails open (allows the request) and reports to error tracking when the ratelimits binding errors", async () => {
    vi.spyOn(env.RATE_LIMIT_10_PER_60S, "limit").mockRejectedValueOnce(
      new Error("ratelimits binding unreachable"),
    );
    const app = makeApp(ipLimiter(60_000, LIMIT));

    const res = await app.request("/");

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ ok: true });
    expect(mockCaptureException).toHaveBeenCalledWith(expect.any(Error), {
      extra: { stage: "rate-limiter-store" },
    });
  });

  it("ipLimiter fails closed (429) without running the handler when opted in", async () => {
    storeState.failMode = true;
    const handler = vi.fn((c: Context<AppEnv>) => c.json({ ok: true }));
    const app = new Hono<AppEnv>();
    app.get("/", ipLimiter(60_000, 1, { failClosed: true }), handler);

    const res = await app.request("/", { headers: { "CF-Connecting-IP": "3.3.3.3" } });

    expect(res.status).toBe(httpStatus.TOO_MANY_REQUESTS);
    expect(await res.json()).toEqual({ success: false, message: errors.TOO_MANY_REQUESTS });
    expect(handler).not.toHaveBeenCalled();
    expect(mockCaptureException).toHaveBeenCalledWith(expect.any(Error), {
      extra: { stage: "rate-limiter-store" },
    });
  });

  it("userLimiter fails closed (429) without running the handler when opted in", async () => {
    storeState.failMode = true;
    const handler = vi.fn((c: Context<AppEnv>) => c.json({ ok: true }));
    const app = new Hono<AppEnv>();
    app.get("/", userLimiter(60_000, 1, { failClosed: true }), handler);

    const res = await app.request("/", { headers: { "CF-Connecting-IP": "3.3.3.4" } });

    expect(res.status).toBe(httpStatus.TOO_MANY_REQUESTS);
    expect(await res.json()).toEqual({ success: false, message: errors.TOO_MANY_REQUESTS });
    expect(handler).not.toHaveBeenCalled();
  });

  it("ipLimiter and userLimiter still fail open by default when the binding errors", async () => {
    vi.spyOn(env.RATE_LIMIT_10_PER_60S, "limit").mockRejectedValue(
      new Error("ratelimits binding unreachable"),
    );

    const ipApp = makeApp(ipLimiter(60_000, LIMIT));
    const ipRes = await ipApp.request("/", { headers: { "CF-Connecting-IP": "4.4.4.4" } });
    expect(ipRes.status).toBe(httpStatus.OK);
    expect(await ipRes.json()).toEqual({ ok: true });

    const userApp = makeApp(userLimiter(60_000, LIMIT));
    const userRes = await userApp.request("/", { headers: { "X-User-Id": "bob" } });
    expect(userRes.status).toBe(httpStatus.OK);
    expect(await userRes.json()).toEqual({ ok: true });
  });

  it("authLimiter fails closed on a sensitive endpoint when the store errors", async () => {
    storeState.failMode = true;
    const app = makeAuthApp();

    const res = await app.request("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "CF-Connecting-IP": "10.0.0.9" },
    });

    expect(res.status).toBe(httpStatus.TOO_MANY_REQUESTS);
    expect(await res.json()).toEqual({ success: false, message: errors.TOO_MANY_REQUESTS });
  });

  it("authLimiter also fails closed on a non-sensitive baseline endpoint when the store errors", async () => {
    storeState.failMode = true;
    const app = makeAuthApp();

    const res = await app.request("/api/auth/sign-out", {
      method: "POST",
      headers: { "CF-Connecting-IP": "10.0.0.10" },
    });

    expect(res.status).toBe(httpStatus.TOO_MANY_REQUESTS);
    expect(await res.json()).toEqual({ success: false, message: errors.TOO_MANY_REQUESTS });
  });

  it("scopes each route's counter independently so one route's limit does not 429 the others", async () => {
    const app = new Hono<AppEnv>();

    app.use("*", async (c, next) => {
      const uid = c.req.header("x-user-id");
      c.set(
        "user",
        uid
          ? {
              id: uid,
              email: "",
              name: "",
              emailVerified: true,
              createdAt: new Date(),
              updatedAt: new Date(),
              image: null,
            }
          : null,
      );
      c.set("session", null);
      await next();
    });

    app.get("/api/organizations/:organizationId", userLimiter(60_000, LIMIT), (c) =>
      c.json({ ok: true }),
    );
    app.get("/api/organizations/:organizationId/members", userLimiter(60_000, LIMIT), (c) =>
      c.json({ ok: true }),
    );
    app.post("/api/organizations/:organizationId/members", userLimiter(60_000, LIMIT), (c) =>
      c.json({ ok: true }),
    );

    const headers = { "X-User-Id": "alice" };

    await exhaust(app, headers, "/api/organizations/t1/members");
    const blocked = await app.request("/api/organizations/t1/members", { headers });
    expect(blocked.status).toBe(httpStatus.TOO_MANY_REQUESTS);

    const post = await app.request("/api/organizations/t1/members", { method: "POST", headers });
    expect(post.status).toBe(httpStatus.OK);

    const organization = await app.request("/api/organizations/t1", { headers });
    expect(organization.status).toBe(httpStatus.OK);

    const otherOrganization = await app.request("/api/organizations/t2/members", { headers });
    expect(otherOrganization.status).toBe(httpStatus.TOO_MANY_REQUESTS);
  });

  it("authLimiter applies a strict per-IP window to the sensitive sign-up endpoint", async () => {
    const app = makeAuthApp();

    const statuses = await hammerAuth(app, "/api/auth/sign-up/email", "10.0.0.1", 11);

    expect(statuses.slice(0, 10).every((s) => s === 200)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  it("authLimiter applies the strict per-IP window to the change-email request", async () => {
    const app = makeAuthApp();

    const statuses = await hammerAuth(app, "/api/auth/change-email", "10.0.0.6", 11);

    expect(statuses.slice(0, 10).every((s) => s === 200)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  it("authLimiter applies the strict per-IP window to asking how an email signs in", async () => {
    const app = makeAuthApp();

    const statuses = await hammerAuth(app, "/api/login-method", "10.0.0.7", 11);

    expect(statuses.slice(0, 10).every((s) => s === 200)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  it("authLimiter throttles each sensitive endpoint in its own per-path bucket", async () => {
    const app = makeAuthApp();

    const signUp = await hammerAuth(app, "/api/auth/sign-up/email", "10.0.0.2", 11);
    expect(signUp[10]).toBe(429);

    const reset = await app.request("/api/auth/request-password-reset", {
      method: "POST",
      headers: { "CF-Connecting-IP": "10.0.0.2" },
    });
    expect(reset.status).toBe(httpStatus.OK);
  });

  it("authLimiter strict bucket isolates clients by IP", async () => {
    const app = makeAuthApp();

    const first = await hammerAuth(app, "/api/auth/send-verification-email", "10.0.0.3", 11);
    expect(first[10]).toBe(429);

    const otherIp = await app.request("/api/auth/send-verification-email", {
      method: "POST",
      headers: { "CF-Connecting-IP": "10.0.0.4" },
    });
    expect(otherIp.status).toBe(httpStatus.OK);
  });

  it("authLimiter applies a looser baseline window to non-sensitive auth endpoints", async () => {
    const app = makeAuthApp();
    const statuses = await hammerAuth(app, "/api/auth/sign-out", "10.0.0.5", 11);

    expect(statuses.every((s) => s === 200)).toBe(true);
  });
});

describe("limiter.middleware counter choice", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetCloudflareFakes();
    counters.clear();
    storeState.failMode = false;
    mockCaptureException.mockReset();
  });

  it("counts a one-minute limit on its per-minute ratelimits binding, not RateLimiterDO", async () => {
    const app = makeApp(ipLimiter(60_000, LIMIT));

    await exhaust(app, {});
    const blocked = await app.request("/");

    expect(blocked.status).toBe(httpStatus.TOO_MANY_REQUESTS);
    expect(await blocked.json()).toEqual({ success: false, message: errors.TOO_MANY_REQUESTS });
    expect(rateLimitCalls.map((call) => call.binding)).toEqual(
      Array.from({ length: LIMIT + 1 }, () => "RATE_LIMIT_10_PER_60S"),
    );
    expect(rateLimitCalls[0]?.key).toBe(UNKNOWN_IP_KEY);
    expect(counters.size).toBe(0);
  });

  it("counts a window that divides 10 s on the 10 s binding at the same rate", async () => {
    await makeApp(ipLimiter(5_000, 30)).request("/");

    expect(rateLimitCalls).toEqual([
      { binding: "RATE_LIMIT_60_PER_10S", key: UNKNOWN_IP_KEY, success: true },
    ]);
  });

  it("counts a window that divides a minute but not 10 s on the minute binding at the same rate", async () => {
    await makeApp(ipLimiter(30_000, 15)).request("/");

    expect(rateLimitCalls).toEqual([
      { binding: "RATE_LIMIT_30_PER_60S", key: UNKNOWN_IP_KEY, success: true },
    ]);
  });

  it('keeps a window longer than a minute on RateLimiterDO, reporting it as the "default" policy', async () => {
    const app = makeApp(ipLimiter(time.FIFTEEN_MINUTES, 2));

    const first = await app.request("/");
    await app.request("/");
    const blocked = await app.request("/");

    expect(first.headers.get("RateLimit-Policy")).toBe('"default";q=2;w=900');
    expect(first.headers.get("RateLimit")).toMatch(/^"default";a=1;w=\d+$/u);
    expect(first.headers.get("Retry-After")).toBeNull();
    expect(blocked.status).toBe(httpStatus.TOO_MANY_REQUESTS);
    expect(blocked.headers.get("RateLimit")).toBe(
      `"default";a=0;w=${blocked.headers.get("Retry-After") ?? ""}`,
    );
    expect([...counters.keys()]).toEqual([UNKNOWN_IP_KEY]);
    expect(rateLimitCalls).toEqual([]);
  });

  it("keeps a window that divides neither 10 s nor a minute on RateLimiterDO", async () => {
    await makeApp(ipLimiter(7_000, 3)).request("/");

    expect([...counters.keys()]).toEqual([UNKNOWN_IP_KEY]);
    expect(rateLimitCalls).toEqual([]);
  });

  it("keeps a fail-closed limiter on RateLimiterDO even when a binding has its rate", async () => {
    const app = makeApp(ipLimiter(60_000, LIMIT, { failClosed: true }));

    await app.request("/");

    expect([...counters.keys()]).toEqual([UNKNOWN_IP_KEY]);
    expect(rateLimitCalls).toEqual([]);
  });

  it("refuses at construction a limit that no ratelimits binding counts", () => {
    expect(() => ipLimiter(60_000, 7)).toThrow(
      "no ratelimits binding RATE_LIMIT_7_PER_60S in wrangler.jsonc for this limiter",
    );
  });
});
