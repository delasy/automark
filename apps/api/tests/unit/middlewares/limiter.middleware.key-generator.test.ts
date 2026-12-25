import { httpStatus, storageKeys } from "@huglead/shared/constants";
import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";
import { rateLimitCalls, resetCloudflareFakes } from "../../helpers/cloudflare-workers.js";

vi.mock("../../../src/env.js", () => ({
  env: {
    E2E: false,
    NODE_ENV: "test",
  },
}));

const { counters, FakeStore } = vi.hoisted(() => {
  const counters = new Map<string, { hits: number; resetAt: number }>();
  return {
    counters,
    FakeStore: class {
      private windowMs = 60_000;

      public init(options: { windowMs: number }): void {
        this.windowMs = options.windowMs;
      }

      public async increment(key: string): Promise<{ resetTime: Date; totalHits: number }> {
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

      public async decrement(key: string): Promise<void> {
        const existing = counters.get(key);

        if (existing) {
          existing.hits -= 1;
        }
      }

      public async resetKey(key: string): Promise<void> {
        counters.delete(key);
      }
    },
  };
});

vi.mock("../../../src/lib/rate-limit-store.js", () => ({
  DurableObjectRateLimitStore: FakeStore,
}));

const { authLimiter, ipLimiter, userLimiter } =
  await import("../../../src/middlewares/limiter.middleware.js");

const D = storageKeys.rateLimitKeyDelimiter;
const utf8 = new TextEncoder();

const BINDING_LIMIT = 10;

const SIGNED_IN_USER: AppEnv["Variables"]["user"] = {
  id: "u1",
  email: "",
  name: "",
  emailVerified: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  image: null,
};

async function statuses(app: Hono<AppEnv>, times: number): Promise<number[]> {
  const seen: number[] = [];

  for (let i = 0; i < times; i++) {
    seen.push((await app.request("/")).status);
  }

  return seen;
}

function bindingKeys(): string[] {
  return [...new Set(rateLimitCalls.map((call) => call.key))];
}

beforeEach(() => {
  resetCloudflareFakes();
  counters.clear();
});

function makeApp(handler: ReturnType<typeof ipLimiter>): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use("*", async (c, next) => {
    c.set("user", null);
    c.set("session", null);
    await next();
  });

  app.use(handler);
  app.get("/", (c) => c.json({ ok: true }));

  return app;
}

function makeRouteApp(
  handler: ReturnType<typeof userLimiter>,
  user: AppEnv["Variables"]["user"],
): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use("*", async (c, next) => {
    c.set("user", user);
    c.set("session", null);
    await next();
  });

  app.get("/organizations/:id", handler, (c) => c.json({ ok: true }));

  return app;
}

function makeAuthApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.on(["GET", "POST"], "/api/auth/*", authLimiter(), (c) => c.json({ ok: true }));
  return app;
}

function onlyKey(): string {
  const [key, ...rest] = counters.keys();
  if (key === undefined || rest.length > 0) {
    throw new Error("expected the limiter to count exactly one key");
  }

  return key;
}

function subjectOf(key: string): string {
  return key.slice(0, key.lastIndexOf(D));
}

describe("limiter keyGenerator (no IP headers fallback)", () => {
  it("ipLimiter falls back to 'unknown' when no IP headers present", async () => {
    const app = makeApp(ipLimiter(60_000, BINDING_LIMIT));

    const seen = await statuses(app, BINDING_LIMIT + 1);

    expect(seen).toEqual([...Array.from({ length: BINDING_LIMIT }, () => 200), 429]);
    expect(bindingKeys()).toEqual([`unknown${D}GET /*`]);
  });

  it("userLimiter falls back to 'unknown' when no user and no IP headers present", async () => {
    const app = makeApp(userLimiter(60_000, BINDING_LIMIT));

    const seen = await statuses(app, BINDING_LIMIT + 1);

    expect(seen).toEqual([...Array.from({ length: BINDING_LIMIT }, () => 200), 429]);
    expect(bindingKeys()).toEqual([`unknown${D}GET /*`]);
  });
});

describe("limiter key shape", () => {
  it("puts the subject before the delimiter and the route scope after it", async () => {
    const app = makeRouteApp(userLimiter(60_000, BINDING_LIMIT), SIGNED_IN_USER);

    const res = await app.request("/organizations/5");

    expect(res.status).toBe(httpStatus.OK);
    expect(bindingKeys()).toEqual([`u1${D}GET /organizations/:id`]);
  });

  it("counts HEAD in GET's route bucket, so alternating them can't double the limit", async () => {
    const app = makeRouteApp(userLimiter(60_000, BINDING_LIMIT), SIGNED_IN_USER);
    const seen: number[] = [];

    for (let i = 0; i <= BINDING_LIMIT; i++) {
      seen.push(
        (await app.request("/organizations/5", { method: i % 2 === 0 ? "HEAD" : "GET" })).status,
      );
    }

    expect(seen).toEqual([...Array.from({ length: BINDING_LIMIT }, () => 200), 429]);
    expect(bindingKeys()).toEqual([`u1${D}GET /organizations/:id`]);
  });

  it("keeps the client IP and the request path in the auth subject", async () => {
    const res = await makeAuthApp().request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "cf-connecting-ip": "203.0.113.7" },
    });

    expect(res.status).toBe(httpStatus.OK);
    expect([...counters.keys()]).toEqual([
      `203.0.113.7 /api/auth/sign-in/email${D}POST /api/auth/*`,
    ]);
  });

  it("caps a multibyte subject at 1 KiB of UTF-8 on a code point boundary", async () => {
    const res = await makeAuthApp().request(`/api/auth/${"%E4%B8%AD".repeat(1_100)}`);

    expect(res.status).toBe(httpStatus.OK);
    const key = onlyKey();
    const subject = subjectOf(key);
    expect(utf8.encode(subject).length).toBeLessThanOrEqual(1_024);
    expect(subject).not.toContain("\uFFFD");
    expect(key.endsWith(`${D}GET /api/auth/*`)).toBe(true);
  });

  it("drops a code point that would cross the cap whole", async () => {
    const res = await makeAuthApp().request(`/api/auth/${"x".repeat(1_000)}%F0%9F%98%80`, {
      headers: { "cf-connecting-ip": "203.0.113.7" },
    });

    expect(res.status).toBe(httpStatus.OK);
    expect(subjectOf(onlyKey())).toBe(`203.0.113.7 /api/auth/${"x".repeat(1_000)}`);
  });
});
