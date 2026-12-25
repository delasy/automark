import { errors, httpStatus } from "@huglead/shared/constants";
import fc from "fast-check";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { requestId } from "hono/request-id";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { httpRequest } from "../../../src/constants/http-request.constant.js";
import type { AppEnv } from "../../../src/lib/factory.js";
import { captureConsoleLines, loggedLines, type LoggedLine } from "../../helpers/console-lines.js";

const { reportedTags } = vi.hoisted(() => ({
  reportedTags: new Array<Record<string, string>>(),
}));

vi.mock("../../../src/lib/error-reporting.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../src/lib/error-reporting.js")>();

  return {
    ...actual,
    reportError: () => {
      reportedTags.push(actual.withErrorScope((scope) => scope.getTags()));
    },
  };
});

const { env } = await import("../../../src/env.js");
const { withErrorScope } = await import("../../../src/lib/error-reporting.js");
const { applyErrorHandler } = await import("../../../src/lib/error-handler.js");
const { addRequestLineFields, recordStage } = await import("../../../src/lib/request-timing.js");
const { requestLog } = await import("../../../src/middlewares/request-log.middleware.js");

const ORGANIZATION_ID = "6f9619ff-8b86-4011-b42d-00c04fc964ff";
const MEMBERS_PATH = `/api/organizations/${ORGANIZATION_ID}/members`;

const USER = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "alice@example.com",
  name: "Alice",
  emailVerified: true,
  image: null,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
};

type Work = () => Promise<void> | void;

interface Actor {
  user?: AppEnv["Variables"]["user"];
}

interface Sent {
  res: Response;
  lines: string[];
}

let now = 0;
let work: Work | undefined;
let actor: Actor = {};

function spend(ms: number): void {
  now += ms;
}

function makeApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use("*", requestId());
  app.use("*", requestLog);
  app.use("*", async (c, next) => {
    c.set("user", actor.user ?? null);
    await next();
  });
  applyErrorHandler(app);

  app.on(["GET", "POST"], "/api/organizations/:organizationId/members", async (c) => {
    await work?.();
    return c.json({ ok: true }, c.req.method === "POST" ? 201 : 200);
  });
  app.options("/api/refused", () => {
    throw new HTTPException(httpStatus.FORBIDDEN, { message: errors.FORBIDDEN });
  });
  app.options("*", (c) => c.body(null, httpStatus.NO_CONTENT));
  app.get("/api/missing", () => {
    throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
  });
  app.get("/api/boom", () => {
    throw new Error("database exploded");
  });
  app.get("/api/plain-text", (c) => c.text("nope", httpStatus.BAD_REQUEST));
  app.get("/api/empty-failure", (c) => c.body(null, httpStatus.BAD_REQUEST));
  app.get("/api/other-json", (c) => c.json({ ok: false }, httpStatus.BAD_REQUEST));
  app.get(
    "/api/broken-json",
    () =>
      new Response("{", {
        status: httpStatus.BAD_REQUEST,
        headers: { "Content-Type": "application/json" },
      }),
  );

  return app;
}

async function send(path: string, init: RequestInit = {}): Promise<Sent> {
  let res = new Response();
  const lines = await captureConsoleLines(async () => {
    res = await makeApp().request(path, init);
  });

  return { res, lines };
}

function requestLines(lines: readonly string[]): LoggedLine[] {
  return loggedLines(lines, "request");
}

function idOf(res: Response): string {
  return z.string().parse(res.headers.get(httpRequest.REQUEST_ID_HEADER));
}

beforeEach(() => {
  now = 0;
  work = undefined;
  actor = {};
  vi.spyOn(performance, "now").mockImplementation(() => now);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("requestLog request line", () => {
  it("logs one JSON line with the response's request id, the method, the path without its query, the status and the duration", async () => {
    work = () => spend(12.4);

    const { res, lines } = await send(`${MEMBERS_PATH}?cursor=abc`);

    expect(res.status).toBe(httpStatus.OK);
    expect(requestLines(lines)).toEqual([
      {
        message: "request",
        requestId: idOf(res),
        method: "GET",
        path: MEMBERS_PATH,
        status: httpStatus.OK,
        ms: 12,
      },
    ]);
  });

  it("logs exactly one line per request, whose id is the X-Request-Id the response carries", async () => {
    await fc.assert(
      fc.asyncProperty(fc.string({ maxLength: 300 }), async (id) => {
        const { res, lines } = await send(MEMBERS_PATH, {
          headers: { [httpRequest.REQUEST_ID_HEADER]: id },
        });

        expect(requestLines(lines)).toEqual([expect.objectContaining({ requestId: idOf(res) })]);
      }),
    );
  });

  it("carries the ids a handler added for its flow", async () => {
    work = () => {
      addRequestLineFields({ organizationId: ORGANIZATION_ID });
      addRequestLineFields({ paddleEventId: "evt_1", paddleEventType: "subscription.updated" });
    };

    const { lines } = await send(MEMBERS_PATH, { method: "POST" });

    expect(requestLines(lines)).toEqual([
      expect.objectContaining({
        organizationId: ORGANIZATION_ID,
        paddleEventId: "evt_1",
        paddleEventType: "subscription.updated",
      }),
    ]);
  });
});

describe("requestLog actor", () => {
  it("names a signed-in user by id, never by email", async () => {
    actor = { user: USER };

    const { lines } = await send(MEMBERS_PATH);

    expect(requestLines(lines)).toEqual([expect.objectContaining({ userId: USER.id })]);
    expect(lines.join("\n")).not.toContain(USER.email);
  });

  it("names no actor on an anonymous request", async () => {
    const { lines } = await send(MEMBERS_PATH);

    const [line] = requestLines(lines);
    expect(line).not.toHaveProperty("userId");
  });
});

describe("requestLog error code", () => {
  it.each([
    ["/api/missing", 404, errors.NOT_FOUND],
    ["/api/boom", 500, errors.INTERNAL_SERVER_ERROR],
  ])("logs the envelope's code of %s", async (path, status, code) => {
    const { res, lines } = await send(path);

    expect(res.status).toBe(status);
    expect(requestLines(lines)).toEqual([expect.objectContaining({ status, error: code })]);
  });

  it.each([
    ["a success", MEMBERS_PATH, 200],
    ["a plain-text failure", "/api/plain-text", 400],
    ["a failure without a content type", "/api/empty-failure", 400],
    ["a JSON failure that isn't the envelope", "/api/other-json", 400],
    ["a failure with malformed JSON", "/api/broken-json", 400],
  ])("logs no error code for %s", async (_case, path, status) => {
    const { lines } = await send(path);

    const [line] = requestLines(lines);
    expect(line).toMatchObject({ status });
    expect(line).not.toHaveProperty("error");
  });
});

describe("requestLog quiet requests", () => {
  it("writes no line for a successful CORS preflight", async () => {
    const { res, lines } = await send(MEMBERS_PATH, { method: "OPTIONS" });

    expect(res.status).toBe(httpStatus.NO_CONTENT);
    expect(lines).toEqual([]);
  });

  it("logs a preflight that failed", async () => {
    const { res, lines } = await send("/api/refused", { method: "OPTIONS" });

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(requestLines(lines)).toEqual([
      expect.objectContaining({
        method: "OPTIONS",
        status: httpStatus.FORBIDDEN,
        error: errors.FORBIDDEN,
        requestId: idOf(res),
      }),
    ]);
  });
});

describe("requestLog timing line", () => {
  it("writes the plain request line, without stage timings, for a request just under SLOW_REQUEST_LOG_MS", async () => {
    work = () => {
      recordStage("d1", 400);
      spend(env.SLOW_REQUEST_LOG_MS - 0.1);
    };

    const { lines } = await send(MEMBERS_PATH, { method: "POST" });

    expect(lines).toHaveLength(1);
    const [line] = requestLines(lines);
    expect(line).not.toHaveProperty("timing");
    expect(line).not.toHaveProperty("d1");
  });

  it("folds the stage timings into the one request line from the threshold on", async () => {
    work = () => {
      recordStage("session", 10.04);
      recordStage("d1", 2.26);
      recordStage("d1", 3);
      recordStage("do", 600.56);
      recordStage("ratelimit", 600.56);
      spend(env.SLOW_REQUEST_LOG_MS);
    };

    const { res, lines } = await send(MEMBERS_PATH, { method: "POST" });

    expect(lines).toHaveLength(1);
    expect(requestLines(lines)).toEqual([
      {
        message: "request",
        timing: "slow request",
        route: "/api/organizations/:organizationId/members",
        d1: { count: 2, ms: 5.3 },
        do: { count: 1, ms: 600.6 },
        stages: {
          session: { count: 1, ms: 10 },
          ratelimit: { count: 1, ms: 600.6 },
        },
        requestId: idOf(res),
        method: "POST",
        path: MEMBERS_PATH,
        status: httpStatus.CREATED,
        ms: env.SLOW_REQUEST_LOG_MS,
      },
    ]);
  });
});

describe("requestLog error-scope tag", () => {
  beforeEach(() => {
    vi.mocked(performance.now).mockRestore();
    reportedTags.length = 0;
  });

  it("tags a 5xx's error report with the X-Request-Id the response carries", async () => {
    vi.spyOn(console, "log").mockReturnValue(undefined);
    const app = makeApp();
    const request = new Request(`https://api.huglead.test/api/boom`);

    const res = await withErrorScope(async () => app.fetch(request));

    expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    expect(reportedTags).toEqual([expect.objectContaining({ request_id: idOf(res) })]);
  });
});
