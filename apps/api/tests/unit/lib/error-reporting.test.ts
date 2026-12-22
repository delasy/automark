import { errors, httpStatus } from "@automark/shared/constants";
import { Hono } from "hono";
import { requestId } from "hono/request-id";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { httpRequest } from "../../../src/constants/http-request.constant.js";
import type { AppEnv } from "../../../src/lib/factory.js";
import {
  resetCloudflareFakes,
  settleBackgroundWork,
  waitUntilPromises,
  waitUntilThrows,
} from "../../helpers/cloudflare-workers.js";

const POSTHOG_KEY = "phc_errorReportingTest";
const RELEASE = "0123456789abcdef0123456789abcdef01234567";
const CAPTURE_URL = "https://eu.i.posthog.com/i/v0/e/";
const USER_HEADER = "x-test-user";

const ALICE = { id: "11111111-1111-4111-8111-111111111111", email: "alice@example.com" };
const BOB = { id: "22222222-2222-4222-8222-222222222222", email: "bob@example.com" };
const USERS = new Map([ALICE, BOB].map((user) => [user.id, user]));

vi.mock("../../../src/env.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../src/env.js")>();

  return {
    env: { ...actual.env, APP_ENV: "production", POSTHOG_KEY, RELEASE },
  };
});

vi.mock("../../../src/lib/auth.js", () => ({
  auth: {
    api: {
      getSession: async ({ headers }: { headers: Headers }) => {
        const user = USERS.get(headers.get(USER_HEADER) ?? "");

        return {
          headers: new Headers(),
          response:
            user === undefined
              ? null
              : { user: { ...user, name: "Test User" }, session: { id: `s_${user.id}` } },
        };
      },
    },
  },
}));

const { addBreadcrumb, reportError, reportMessage, withErrorScope } =
  await import("../../../src/lib/error-reporting.js");
const { applyErrorHandler } = await import("../../../src/lib/error-handler.js");
const { requestLog } = await import("../../../src/middlewares/request-log.middleware.js");
const { attachSession } = await import("../../../src/middlewares/session.middleware.js");

const CaptureSchema = z.object({
  api_key: z.string(),
  event: z.string(),
  distinct_id: z.string(),
  properties: z.record(z.string(), z.unknown()),
});

type Capture = z.infer<typeof CaptureSchema>;

const sendSpy = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

function sentCaptures(): Array<{ capture: Capture; raw: string; url: string }> {
  return sendSpy.mock.calls.map(([url, init]) => {
    const raw = z.string().parse(init.body);

    return { capture: CaptureSchema.parse(JSON.parse(raw)), raw, url };
  });
}

interface Gate {
  open: () => void;
  wait: Promise<void>;
}

function gate(): Gate {
  const { promise, resolve } = Promise.withResolvers<void>();

  return { open: () => resolve(), wait: promise };
}

function appThrowing(beforeThrow?: (user: string | undefined) => Promise<void>): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use("*", requestId());
  app.use("*", requestLog);
  app.use("/api/*", attachSession);
  app.get("/api/explode", async (c) => {
    await beforeThrow?.(c.var.user?.id);
    addBreadcrumb({ category: "route", message: `about to fail for ${c.var.user?.id ?? "none"}` });
    throw new Error(`route failed for ${c.var.user?.id ?? "anonymous"}`);
  });
  applyErrorHandler(app);

  return app;
}

async function requestAs(app: Hono<AppEnv>, userId?: string): Promise<Response> {
  return withErrorScope(async () =>
    app.request("/api/explode", userId === undefined ? {} : { headers: { [USER_HEADER]: userId } }),
  );
}

beforeEach(() => {
  resetCloudflareFakes();
  sendSpy.mockReset();
  sendSpy.mockResolvedValue(new Response(null));
  vi.stubGlobal("fetch", sendSpy);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("api error reporting", () => {
  it("sends a route's thrown error as one $exception to PostHog's EU ingest inside waitUntil, tagged with its request and its user's id only", async () => {
    const res = await requestAs(appThrowing(), ALICE.id);

    expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    expect(waitUntilPromises).toHaveLength(1);
    await settleBackgroundWork();

    const [sent, ...rest] = sentCaptures();
    expect(rest).toEqual([]);
    expect(sent?.url).toBe(CAPTURE_URL);
    expect(sent?.capture).toMatchObject({
      api_key: POSTHOG_KEY,
      event: "$exception",
      distinct_id: ALICE.id,
      properties: {
        service: "api",
        environment: "production",
        release: RELEASE,
        request_id: res.headers.get(httpRequest.REQUEST_ID_HEADER),
        $exception_list: [
          { type: "Error", value: `route failed for ${ALICE.id}`, mechanism: { handled: true } },
        ],
      },
    });
    expect(sent?.capture.properties).not.toHaveProperty("$process_person_profile");
    expect(sent?.raw).not.toContain(ALICE.email);
    expect(sent?.raw).not.toContain("Test User");
  });

  it("keeps two concurrent requests' reports apart: each carries only its own request id, user and breadcrumbs", async () => {
    const aliceReached = gate();
    const bobReached = gate();
    const release = gate();
    const app = appThrowing(async (userId) => {
      (userId === ALICE.id ? aliceReached : bobReached).open();
      await release.wait;
    });

    const alice = requestAs(app, ALICE.id);
    const bob = requestAs(app, BOB.id);
    await Promise.all([aliceReached.wait, bobReached.wait]);
    release.open();
    const responses = await Promise.all([alice, bob]);
    await settleBackgroundWork();

    const requestIds = responses.map((res) => res.headers.get(httpRequest.REQUEST_ID_HEADER));
    const reports = sentCaptures().map(({ capture }) => ({
      user: capture.distinct_id,
      requestId: capture.properties["request_id"],
      breadcrumbs: capture.properties["breadcrumbs"],
    }));

    expect(new Set(requestIds).size).toBe(2);
    expect(reports).toHaveLength(2);
    expect(reports).toEqual(
      expect.arrayContaining(
        [ALICE, BOB].map((user, i) => ({
          user: user.id,
          requestId: requestIds[i],
          breadcrumbs: [expect.objectContaining({ message: `about to fail for ${user.id}` })],
        })),
      ),
    );
  });

  it("sends an anonymous report that creates no person when no one is signed in", async () => {
    await requestAs(appThrowing());
    await settleBackgroundWork();

    const [sent] = sentCaptures();
    expect(sent?.capture.properties).toMatchObject({ $process_person_profile: false });
    expect(USERS.has(sent?.capture.distinct_id ?? "")).toBe(false);
  });

  it("answers the request as usual when the send fails", async () => {
    sendSpy.mockRejectedValue(new TypeError("fetch failed"));

    const res = await requestAs(appThrowing(), ALICE.id);
    await settleBackgroundWork();

    expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    expect(await res.json()).toEqual({ success: false, message: errors.INTERNAL_SERVER_ERROR });
    expect(sendSpy).toHaveBeenCalledTimes(1);
  });

  it("still sends a report made where no invocation can hold it, without throwing", async () => {
    waitUntilThrows.value = true;

    expect(() => {
      reportMessage("Module-scope check skipped", "warning", {
        extra: { reason: "busy" },
      });
    }).not.toThrow();
    expect(waitUntilPromises).toEqual([]);
    expect(sendSpy).toHaveBeenCalledTimes(1);

    const [sent] = sentCaptures();
    expect(sent?.capture.properties).toMatchObject({
      $exception_level: "warning",
      reason: "busy",
      $exception_list: [{ value: "Module-scope check skipped" }],
    });
  });

  it("reports outside any error scope anonymously, with no tags", async () => {
    reportError(new Error("module-level failure"));
    await settleBackgroundWork();

    const [sent] = sentCaptures();
    expect(sent?.capture.properties).not.toHaveProperty("request_id");
    expect(sent?.capture.properties).toMatchObject({ $process_person_profile: false });
  });
});
