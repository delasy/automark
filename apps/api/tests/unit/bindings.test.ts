import { httpStatus } from "@automark/shared/constants";
import type { DurableObjectNamespace, DurableObjectStub } from "@cloudflare/workers-types";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import * as z from "zod";
import { durableObject, RATE_LIMIT_BINDING_NAMES } from "../../src/bindings.js";
import {
  RequestTiming,
  runWithRequestTiming,
  type DurableObjectCallStage,
} from "../../src/lib/request-timing.js";
import {
  durableObjectCalls,
  env,
  resetCloudflareFakes,
  respondWith,
} from "../helpers/cloudflare-workers.js";

const SignalInitSchema = z.object({ signal: z.instanceof(AbortSignal) });

beforeEach(() => {
  resetCloudflareFakes();
});

function namespaceAnswering(reply: unknown): DurableObjectNamespace {
  const namespace = mockDeep<DurableObjectNamespace>();
  const stub = mockDeep<DurableObjectStub>();

  Object.defineProperty(stub, "fetch", { value: vi.fn(async () => reply) });
  namespace.get.mockReturnValue(stub);

  return namespace;
}

describe("durableObject", () => {
  it("forwards the call to the named object and hands its reply back", async () => {
    respondWith("CLAIMS", "claim", () => new Response("ok", { status: httpStatus.ACCEPTED }));

    const response = await durableObject(env.CLAIMS, "key-1").fetch(
      new URL("https://durable-object.invalid/claim"),
      {
        body: '{"ttlMs":1}',
        headers: { "Content-Type": "application/json" },
        method: "POST",
      },
    );

    expect(response.status).toBe(httpStatus.ACCEPTED);
    expect(await response.text()).toBe("ok");
    expect(durableObjectCalls).toEqual([
      {
        action: "claim",
        init: {
          body: '{"ttlMs":1}',
          headers: { "content-type": "application/json" },
          method: "POST",
        },
        name: "key-1",
        namespace: "CLAIMS",
      },
    ]);
  });

  it("sends no body when the caller sends none", async () => {
    await durableObject(env.CLAIMS, "key-1").fetch("https://durable-object.invalid/read", {
      body: null,
    });

    expect(durableObjectCalls[0]?.init).toEqual({
      body: undefined,
      headers: {},
      method: undefined,
    });
  });

  it("hands the caller's abort signal to the object's fetch", async () => {
    const controller = new AbortController();

    await durableObject(env.CLAIMS, "key-1").fetch("https://durable-object.invalid/read", {
      signal: controller.signal,
    });

    expect(durableObjectCalls[0]?.init).toEqual({
      body: undefined,
      headers: {},
      method: undefined,
      signal: controller.signal,
    });
    expect(SignalInitSchema.parse(durableObjectCalls[0]?.init).signal).toBe(controller.signal);
  });

  it("refuses a non-string body before waking the object", async () => {
    await expect(
      durableObject(env.CLAIMS, "key-1").fetch("https://durable-object.invalid/claim", {
        body: new URLSearchParams({ a: "1" }),
        method: "POST",
      }),
    ).rejects.toThrow("Durable Object calls must send a string body");

    expect(durableObjectCalls).toEqual([]);
  });

  it("rejects a reply that is not a Response", async () => {
    await expect(
      durableObject(namespaceAnswering({ ok: true }), "key-1").fetch(
        "https://durable-object.invalid/claim",
      ),
    ).rejects.toThrow("Durable Object stub answered with a non-Response");
  });
});

describe("durableObject timing", () => {
  async function timedCall(
    stage: DurableObjectCallStage | undefined,
    action = "claim",
  ): Promise<RequestTiming> {
    const timing = new RequestTiming();

    await runWithRequestTiming(timing, async () =>
      durableObject(env.CLAIMS, "key-1", stage).fetch(`https://durable-object.invalid/${action}`),
    );

    return timing;
  }

  it("times a call under do by default", async () => {
    const timing = await timedCall(undefined);

    expect([...timing.stages]).toEqual([["do", { count: 1, ms: expect.any(Number) }]]);
  });

  it("times a limiter call under ratelimit only, so it is never counted twice", async () => {
    const timing = await timedCall("ratelimit");

    expect([...timing.stages]).toEqual([["ratelimit", { count: 1, ms: expect.any(Number) }]]);
  });
});

describe("RATE_LIMIT_BINDING_NAMES", () => {
  const WranglerRateLimitsSchema = z.object({
    ratelimits: z.array(
      z.object({
        name: z.string(),
        namespace_id: z.string(),
        simple: z.object({ limit: z.number().int(), period: z.number().int() }),
      }),
    ),
  });

  function wranglerRateLimits(): z.infer<typeof WranglerRateLimitsSchema>["ratelimits"] {
    const configPath = fileURLToPath(new URL("../../wrangler.jsonc", import.meta.url));
    const parsed = ts.parseConfigFileTextToJson(configPath, readFileSync(configPath, "utf8"));

    return WranglerRateLimitsSchema.parse(parsed.config).ratelimits;
  }

  it("names exactly the ratelimits wrangler.jsonc binds, each counting the limit and period its name says", () => {
    const ratelimits = wranglerRateLimits();

    expect(ratelimits.map((binding) => binding.name).toSorted()).toEqual(
      [...RATE_LIMIT_BINDING_NAMES].toSorted(),
    );
    expect(new Set(ratelimits.map((binding) => binding.namespace_id)).size).toBe(ratelimits.length);
    for (const { name, simple } of ratelimits) {
      expect(name).toBe(`RATE_LIMIT_${String(simple.limit)}_PER_${String(simple.period)}S`);
    }
  });
});
