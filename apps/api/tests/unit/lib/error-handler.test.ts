import { errors, httpStatus } from "@automark/shared/constants";
import type { ErrorResponse } from "@automark/shared/dtos";
import fc from "fast-check";
import type { Handler } from "hono";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { validator } from "hono/validator";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import type { AppEnv } from "../../../src/lib/factory.js";

const { mockCaptureException } = vi.hoisted(() => ({
  mockCaptureException: vi.fn(),
}));

vi.mock("../../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/lib/error-reporting.js")>()),
  reportError: mockCaptureException,
}));

const { applyErrorHandler } = await import("../../../src/lib/error-handler.js");
const { PlanLimitReachedError } = await import("../../../src/services/team-plan.service.js");
const { env } = await import("../../../src/env.js");

type NodeEnv = typeof env.NODE_ENV;

const STARTING_NODE_ENV = env.NODE_ENV;

class UpstreamError extends Error {
  public readonly status: number;

  public constructor(message: string, status: number) {
    super(message);
    this.name = "UpstreamError";
    this.status = status;
  }
}

const nodeEnvArb = fc.constantFrom<NodeEnv>("development", "test", "production");
const errorCodeArb = fc.constantFrom(...Object.values(errors));
const clientErrorStatusArb = fc.constantFrom(400, 401, 402, 403, 404, 409, 410, 413, 422, 429);
const serverErrorStatusArb = fc.constantFrom(500, 501, 502, 503, 504, 507);

const thrownMessageArb = fc.oneof(
  fc.string(),
  fc.string({ unit: "grapheme" }),
  errorCodeArb,
  fc.constant("Malformed JSON in request body"),
);

const unexpectedErrorArb: fc.Arbitrary<Error> = fc.oneof(
  thrownMessageArb.map((message) => new Error(message)),
  thrownMessageArb.map((message) => new TypeError(message)),
  thrownMessageArb.map((message) => new SyntaxError(message)),
  fc
    .tuple(thrownMessageArb, fc.integer({ min: 400, max: 599 }))
    .map(([message, status]) => new UpstreamError(message, status)),
  fc
    .tuple(thrownMessageArb, thrownMessageArb)
    .map(([message, cause]) => new Error(message, { cause: new Error(cause) })),
);

beforeEach(() => {
  mockCaptureException.mockReset();
});

afterEach(() => {
  env.NODE_ENV = STARTING_NODE_ENV;
  vi.unstubAllEnvs();
});

function setNodeEnv(nodeEnv: NodeEnv): void {
  env.NODE_ENV = nodeEnv;
  vi.stubEnv("NODE_ENV", nodeEnv);
}

function makeApp(handler: Handler<AppEnv>): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.get("/test", handler);
  applyErrorHandler(app);
  return app;
}

function throwing(err: Error): Hono<AppEnv> {
  return makeApp(() => {
    throw err;
  });
}

describe("applyErrorHandler", () => {
  it("answers every unexpected error with the one generic 500 body in every NODE_ENV and reports it", async () => {
    await fc.assert(
      fc.asyncProperty(nodeEnvArb, unexpectedErrorArb, async (nodeEnv, thrown) => {
        mockCaptureException.mockReset();
        setNodeEnv(nodeEnv);

        const res = await throwing(thrown).request("/test");

        expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
        expect(await res.json()).toEqual({ success: false, message: errors.INTERNAL_SERVER_ERROR });
        expect(mockCaptureException).toHaveBeenCalledExactlyOnceWith(thrown);
      }),
      {
        examples: [
          ["development", new Error("kaboom")],
          ["production", new Error("kaboom-with-secrets")],
        ],
      },
    );
  });

  it("keeps a 5xx HTTPException's status and authored code in every NODE_ENV and reports it", async () => {
    await fc.assert(
      fc.asyncProperty(
        nodeEnvArb,
        serverErrorStatusArb,
        errorCodeArb,
        async (nodeEnv, status, code) => {
          mockCaptureException.mockReset();
          setNodeEnv(nodeEnv);
          const thrown = new HTTPException(status, { message: code });

          const res = await throwing(thrown).request("/test");

          expect(res.status).toBe(status);
          expect(await res.json()).toEqual({ success: false, message: code });
          expect(mockCaptureException).toHaveBeenCalledExactlyOnceWith(thrown);
        },
      ),
      { examples: [["production", 503, errors.SERVICE_UNAVAILABLE]] },
    );
  });

  it("keeps a 4xx HTTPException's status and code in every NODE_ENV without reporting it", async () => {
    await fc.assert(
      fc.asyncProperty(
        nodeEnvArb,
        clientErrorStatusArb,
        errorCodeArb,
        async (nodeEnv, status, code) => {
          mockCaptureException.mockReset();
          setNodeEnv(nodeEnv);

          const res = await throwing(new HTTPException(status, { message: code })).request("/test");

          expect(res.status).toBe(status);
          expect(await res.json()).toEqual({ success: false, message: code });
          expect(mockCaptureException).not.toHaveBeenCalled();
        },
      ),
      { examples: [["production", 401, errors.UNAUTHORIZED]] },
    );
  });

  it("returns 400 with INVALID_DATA and per-field details for a ZodError", async () => {
    const app = makeApp(() => {
      const schema = z.object({ name: z.string(), age: z.number().int().min(18) });
      const result = schema.safeParse({ name: 42, age: 5 });

      if (!result.success) {
        throw result.error;
      }

      return null;
    });

    const res = await app.request("/test");
    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    const body = (await res.json()) as ErrorResponse;
    expect(body.message).toBe(errors.INVALID_DATA);
    expect(body.details?.map((d) => d.field).sort()).toEqual(["age", "name"]);
  });

  it("answers a malformed JSON body with 400 INVALID_DATA and one root detail, unreported", async () => {
    const app = new Hono<AppEnv>();
    app.post(
      "/test",
      validator("json", (value) => value),
      (c) => c.body(null),
    );
    applyErrorHandler(app);

    const res = await app.request("/test", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"name":',
    });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(await res.json()).toEqual({
      success: false,
      message: errors.INVALID_DATA,
      details: [{ field: "", message: "Malformed JSON in request body" }],
    });
    expect(mockCaptureException).not.toHaveBeenCalled();
  });

  it("names the team's plan on a PLAN_LIMIT_REACHED refusal", async () => {
    const res = await throwing(new PlanLimitReachedError("business")).request("/test");
    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(await res.json()).toEqual({
      success: false,
      message: errors.PLAN_LIMIT_REACHED,
      plan: "business",
    });
  });

  it("names the scheduled downgrade whose smaller cap refused the change", async () => {
    const res = await throwing(
      new PlanLimitReachedError("business", {
        plan: "team",
        effectiveAt: new Date("2026-08-01T00:00:00.000Z"),
      }),
    ).request("/test");
    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(await res.json()).toEqual({
      success: false,
      message: errors.PLAN_LIMIT_REACHED,
      plan: "business",
      scheduledDowngrade: { plan: "team", effectiveAt: "2026-08-01T00:00:00.000Z" },
    });
  });

  it("falls back to INTERNAL_SERVER_ERROR when an HTTPException has an empty message", async () => {
    const res = await throwing(new HTTPException(httpStatus.UNAUTHORIZED, { message: "" })).request(
      "/test",
    );
    expect(res.status).toBe(httpStatus.UNAUTHORIZED);
    expect(((await res.json()) as ErrorResponse).message).toBe(errors.INTERNAL_SERVER_ERROR);
    expect(mockCaptureException).not.toHaveBeenCalled();
  });
});
