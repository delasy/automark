import { httpStatus, storageKeys, time } from "@automark/shared/constants";
import type { Context } from "hono";
import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";
import { rateLimitCalls, resetCloudflareFakes } from "../../helpers/cloudflare-workers.js";

const { connInfoState } = vi.hoisted(() => ({
  connInfoState: { throws: false },
}));

vi.mock("../../../src/env.js", () => ({ env: { E2E: false, NODE_ENV: "test" } }));

vi.mock("hono/cloudflare-workers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("hono/cloudflare-workers")>();

  return {
    ...actual,
    getConnInfo: (c: Context) => {
      if (connInfoState.throws) {
        throw new Error("no connection info on this request");
      }

      return actual.getConnInfo(c);
    },
  };
});

const { counters, storeState, FakeStore, mockCaptureException } = vi.hoisted(() => {
  const counters = new Map<string, { hits: number; resetAt: number }>();
  const storeState = { initFails: false };
  return {
    counters,
    storeState,
    mockCaptureException: vi.fn(),
    FakeStore: class {
      private windowMs = 60_000;

      public init(options: { windowMs: number }): void {
        if (storeState.initFails) {
          throw new Error("init failed");
        }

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

vi.mock("../../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/lib/error-reporting.js")>()),
  reportError: mockCaptureException,
}));

vi.mock("../../../src/lib/rate-limit-store.js", () => ({
  DurableObjectRateLimitStore: FakeStore,
}));

const { ipLimiter } = await import("../../../src/middlewares/limiter.middleware.js");

const LIMIT = 10;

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

async function statuses(
  app: Hono<AppEnv>,
  headersFor: (index: number) => Record<string, string>,
  times: number,
): Promise<number[]> {
  const seen: number[] = [];

  for (let i = 0; i < times; i++) {
    seen.push((await app.request("/", { headers: headersFor(i) })).status);
  }

  return seen;
}

function countedKeys(): string[] {
  return [...new Set(rateLimitCalls.map((call) => call.key))];
}

const D = storageKeys.rateLimitKeyDelimiter;

beforeEach(() => {
  resetCloudflareFakes();
  storeState.initFails = false;
  connInfoState.throws = false;
  counters.clear();
  mockCaptureException.mockReset();
});

describe("limiter clientIp connecting-IP keying", () => {
  it("shares one bucket across X-Forwarded-For values sent from one connecting IP", async () => {
    const app = makeApp(ipLimiter(60_000, LIMIT));

    const seen = await statuses(
      app,
      (i) => ({ "CF-Connecting-IP": "203.0.113.7", "X-Forwarded-For": `1.2.3.${String(i)}` }),
      LIMIT + 1,
    );

    expect(seen).toEqual([...Array.from({ length: LIMIT }, () => 200), 429]);
    expect(countedKeys()).toEqual([`203.0.113.7${D}GET /*`]);
  });

  it("gives each connecting IP its own bucket", async () => {
    const app = makeApp(ipLimiter(60_000, LIMIT));

    await statuses(app, () => ({ "CF-Connecting-IP": "203.0.113.7" }), LIMIT);
    const second = await app.request("/", { headers: { "CF-Connecting-IP": "203.0.113.8" } });

    expect(second.status).toBe(httpStatus.OK);
    expect(countedKeys()).toEqual([`203.0.113.7${D}GET /*`, `203.0.113.8${D}GET /*`]);
  });

  it("ignores X-Forwarded-For when no connecting IP is present", async () => {
    const app = makeApp(ipLimiter(60_000, LIMIT));

    const seen = await statuses(
      app,
      (i) => ({ "X-Forwarded-For": `9.9.9.${String(i)}` }),
      LIMIT + 1,
    );

    expect(seen).toEqual([...Array.from({ length: LIMIT }, () => 200), 429]);
    expect(countedKeys()).toEqual([`unknown${D}GET /*`]);
    expect(mockCaptureException).not.toHaveBeenCalled();
  });
});

describe("limiter clientIp connection-info failure", () => {
  it("reports the failure and buckets the request under unknown", async () => {
    connInfoState.throws = true;
    const app = makeApp(ipLimiter(60_000, LIMIT));

    const seen = await statuses(
      app,
      (i) => ({ "CF-Connecting-IP": `203.0.113.${String(i)}` }),
      LIMIT + 1,
    );

    expect(seen).toEqual([...Array.from({ length: LIMIT }, () => 200), 429]);
    expect(countedKeys()).toEqual([`unknown${D}GET /*`]);
    expect(mockCaptureException).toHaveBeenCalledWith(expect.any(Error), {
      extra: { stage: "client-ip-resolve" },
    });
  });
});

describe("limiter store initialization resilience", () => {
  it("serves the request when constructing the store throws", async () => {
    storeState.initFails = true;
    const app = makeApp(ipLimiter(time.FIFTEEN_MINUTES, 5));

    const res = await app.request("/", { headers: { "CF-Connecting-IP": "203.0.113.7" } });

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ ok: true });
    expect(mockCaptureException).toHaveBeenCalledWith(expect.any(Error), {
      extra: { stage: "rate-limiter-store" },
    });
  });
});
