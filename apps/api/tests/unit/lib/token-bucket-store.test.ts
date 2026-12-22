import { httpStatus } from "@automark/shared/constants";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  durableObjectCalls,
  resetCloudflareFakes,
  respondWith,
} from "../../helpers/cloudflare-workers.js";

const { mockCaptureException } = vi.hoisted(() => ({ mockCaptureException: vi.fn() }));

vi.mock("../../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/lib/error-reporting.js")>()),
  reportError: mockCaptureException,
}));

const { rateLimiter } = await import("../../../src/constants/rate-limiter.constant.js");
const { TokenBucketStore } = await import("../../../src/lib/token-bucket-store.js");
const { RequestTiming, runWithRequestTiming } = await import("../../../src/lib/request-timing.js");

beforeEach(() => {
  mockCaptureException.mockReset();
  resetCloudflareFakes();
});

function keyBuilder(id: string): string {
  return `tb:test:${id}`;
}

function requestBody(index = 0): unknown {
  const init = durableObjectCalls[index]?.init as { body: string };
  return JSON.parse(init.body);
}

describe("TokenBucketStore.tryAcquire", () => {
  it("asks the bucket's own object for a token with the capacity, refill rate and ttl", async () => {
    respondWith("RATE_LIMITER", "token-bucket", () => ({ allowed: true }));

    expect(await new TokenBucketStore(60, { keyBuilder }).tryAcquire("r_1")).toBe(true);
    expect(durableObjectCalls).toEqual([
      expect.objectContaining({
        action: "token-bucket",
        name: "tb:test:r_1",
        namespace: "RATE_LIMITER",
      }),
    ]);
    expect(requestBody()).toEqual({
      capacity: 60,
      refillPerMs: 60 / rateLimiter.WINDOW_MS,
      ttlMs: rateLimiter.WINDOW_MS,
    });
  });

  it("returns false when the object reports the bucket is empty", async () => {
    respondWith("RATE_LIMITER", "token-bucket", () => ({ allowed: false }));

    expect(await new TokenBucketStore(10, { keyBuilder }).tryAcquire("r_1")).toBe(false);
  });

  it("honors a custom window for the refill rate and a custom ttl", async () => {
    respondWith("RATE_LIMITER", "token-bucket", () => ({ allowed: true }));

    await new TokenBucketStore(10, { keyBuilder, windowMs: 1000, ttlMs: 2000 }).tryAcquire("r_1");

    expect(requestBody()).toEqual({ capacity: 10, refillPerMs: 10 / 1000, ttlMs: 2000 });
  });

  it("fails open (returns true) and reports to error tracking when the object call fails", async () => {
    respondWith(
      "RATE_LIMITER",
      "token-bucket",
      () => new Response("nope", { status: httpStatus.INTERNAL_SERVER_ERROR }),
    );

    expect(await new TokenBucketStore(10, { keyBuilder }).tryAcquire("r_1")).toBe(true);
    expect(mockCaptureException).toHaveBeenCalledWith(expect.any(Error), {
      extra: { op: "token-bucket", key: "tb:test:r_1" },
    });
  });

  it("fails closed (returns false) and reports to error tracking when failClosed and the call fails", async () => {
    respondWith(
      "RATE_LIMITER",
      "token-bucket",
      () => new Response("nope", { status: httpStatus.INTERNAL_SERVER_ERROR }),
    );

    expect(await new TokenBucketStore(10, { keyBuilder, failClosed: true }).tryAcquire("r_1")).toBe(
      false,
    );
    expect(mockCaptureException).toHaveBeenCalledWith(expect.any(Error), {
      extra: { op: "token-bucket", key: "tb:test:r_1" },
    });
  });

  it("still allows a fail-closed bucket while the limiter is healthy", async () => {
    respondWith("RATE_LIMITER", "token-bucket", () => ({ allowed: true }));

    expect(await new TokenBucketStore(10, { keyBuilder, failClosed: true }).tryAcquire("r_1")).toBe(
      true,
    );
  });
});

describe("TokenBucketStore.evict", () => {
  it("resets the bucket's object", async () => {
    await new TokenBucketStore(10, { keyBuilder }).evict("r_1");

    expect(durableObjectCalls).toEqual([
      expect.objectContaining({ action: "reset", name: "tb:test:r_1" }),
    ]);
  });

  it("reports to error tracking without throwing when the reset fails", async () => {
    respondWith(
      "RATE_LIMITER",
      "reset",
      () => new Response("nope", { status: httpStatus.INTERNAL_SERVER_ERROR }),
    );

    await expect(new TokenBucketStore(10, { keyBuilder }).evict("r_1")).resolves.toBeUndefined();
    expect(mockCaptureException).toHaveBeenCalledWith(expect.any(Error), {
      extra: { op: "token-bucket-evict", key: "tb:test:r_1" },
    });
  });
});

describe("TokenBucketStore timing", () => {
  it("counts a token request once, under ratelimit and never under do", async () => {
    respondWith("RATE_LIMITER", "token-bucket", () => ({ allowed: true }));
    const timing = new RequestTiming();

    await runWithRequestTiming(timing, async () =>
      new TokenBucketStore(10, { keyBuilder }).tryAcquire("r_1"),
    );

    expect([...timing.stages]).toEqual([["ratelimit", { count: 1, ms: expect.any(Number) }]]);
  });

  it("counts a bucket eviction once, under ratelimit and never under do", async () => {
    const timing = new RequestTiming();

    await runWithRequestTiming(timing, async () =>
      new TokenBucketStore(10, { keyBuilder }).evict("r_1"),
    );

    expect([...timing.stages]).toEqual([["ratelimit", { count: 1, ms: expect.any(Number) }]]);
  });
});
