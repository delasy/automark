import { storageKeys } from "@huglead/shared/constants";
import { beforeEach, describe, expect, it } from "vitest";
import * as z from "zod";
import { DurableObjectRateLimitStore } from "../../../src/lib/rate-limit-store.js";
import { RequestTiming, runWithRequestTiming } from "../../../src/lib/request-timing.js";
import {
  durableObjectCalls,
  resetCloudflareFakes,
  respondWith,
} from "../../helpers/cloudflare-workers.js";

beforeEach(() => {
  resetCloudflareFakes();
});

const D = storageKeys.rateLimitKeyDelimiter;
const RESET_AT = new Date("2026-08-27T12:00:00.000Z").getTime();
const MEMBERS_KEY = `u1${D}GET /api/organizations/:organizationId/members`;

function requestBody(index = 0): unknown {
  const init = z.object({ body: z.string() }).safeParse(durableObjectCalls[index]?.init);
  if (!init.success) {
    throw new Error("Durable Object call did not contain a serialized request body");
  }

  return JSON.parse(init.data.body);
}

function objectNames(): string[] {
  return durableObjectCalls.map((call) => call.name);
}

describe("DurableObjectRateLimitStore.increment", () => {
  it("sends the full key to its own object and returns the window", async () => {
    respondWith("RATE_LIMITER", "window-increment", () => ({ resetAt: RESET_AT, totalHits: 3 }));
    const store = new DurableObjectRateLimitStore();
    store.init({ windowMs: 15_000 });

    const info = await store.increment(MEMBERS_KEY);

    expect(info).toEqual({ resetTime: new Date(RESET_AT), totalHits: 3 });
    expect(durableObjectCalls).toEqual([
      expect.objectContaining({
        action: "window-increment",
        name: `${storageKeys.rateLimitPrefix}${MEMBERS_KEY}`,
        namespace: "RATE_LIMITER",
      }),
    ]);
    expect(requestBody()).toEqual({ key: MEMBERS_KEY, windowMs: 15_000 });
  });

  it("falls back to a one-minute window when init was never called", async () => {
    respondWith("RATE_LIMITER", "window-increment", () => ({ resetAt: RESET_AT, totalHits: 1 }));

    await new DurableObjectRateLimitStore().increment(MEMBERS_KEY);

    expect(requestBody()).toEqual({ key: MEMBERS_KEY, windowMs: 60_000 });
  });

  it("sends two route scopes of the same subject to different objects", async () => {
    respondWith("RATE_LIMITER", "window-increment", () => ({ resetAt: RESET_AT, totalHits: 1 }));
    const store = new DurableObjectRateLimitStore();

    await store.increment(MEMBERS_KEY);
    await store.increment(`u1${D}POST /api/organizations`);

    expect(objectNames()).toEqual([
      `${storageKeys.rateLimitPrefix}${MEMBERS_KEY}`,
      `${storageKeys.rateLimitPrefix}u1${D}POST /api/organizations`,
    ]);
    expect(requestBody(1)).toEqual({ key: `u1${D}POST /api/organizations`, windowMs: 60_000 });
  });

  it("names the object after the whole key when the key has no delimiter", async () => {
    respondWith("RATE_LIMITER", "window-increment", () => ({ resetAt: RESET_AT, totalHits: 1 }));

    await new DurableObjectRateLimitStore().increment("ip:1.2.3.4");

    expect(objectNames()).toEqual([`${storageKeys.rateLimitPrefix}ip:1.2.3.4`]);
  });

  it("keeps the whole key in the object name when the subject itself contains a delimiter", async () => {
    respondWith("RATE_LIMITER", "window-increment", () => ({ resetAt: RESET_AT, totalHits: 1 }));
    const key = `1.2.3.4 /api/auth/x${D}y${D}POST /api/auth/*`;

    await new DurableObjectRateLimitStore().increment(key);

    expect(objectNames()).toEqual([`${storageKeys.rateLimitPrefix}${key}`]);
    expect(requestBody()).toEqual({ key, windowMs: 60_000 });
  });
});

describe("DurableObjectRateLimitStore.release", () => {
  it("names the window the hit was counted in to the object of the key", async () => {
    await new DurableObjectRateLimitStore().release(MEMBERS_KEY, new Date(RESET_AT));

    expect(durableObjectCalls).toEqual([
      expect.objectContaining({
        action: "window-release",
        name: `${storageKeys.rateLimitPrefix}${MEMBERS_KEY}`,
        namespace: "RATE_LIMITER",
      }),
    ]);
    expect(requestBody()).toEqual({ key: MEMBERS_KEY, resetAt: RESET_AT });
  });
});

describe("DurableObjectRateLimitStore timing", () => {
  it("counts the limiter call once, under ratelimit and never under do", async () => {
    respondWith("RATE_LIMITER", "*", () => ({ resetAt: RESET_AT, totalHits: 1 }));
    const timing = new RequestTiming();

    await runWithRequestTiming(timing, async () =>
      new DurableObjectRateLimitStore().increment(MEMBERS_KEY),
    );

    expect([...timing.stages]).toEqual([["ratelimit", { count: 1, ms: expect.any(Number) }]]);
  });
});
