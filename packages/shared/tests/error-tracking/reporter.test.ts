import fc from "fast-check";
import { type MockInstance, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import {
  type ErrorReporterConfig,
  DEFAULT_CAPTURE_URL,
  createErrorReporter,
} from "../../src/error-tracking/index.js";
import { ErrorScope } from "../../src/error-tracking/scope.js";

const KEY = "phc_test_key";
const NOW = "2026-03-04T05:06:07.000Z";
const EU_INGEST_URL = "https://eu.i.posthog.com/i/v0/e/";
const MAX_STRING_LENGTH = 1024;
const TRUNCATION_MARK = "…";

const NODE_STACK = [
  "Error: boom",
  "    at handler (file:///app/dist/index.js:10:5)",
  "    at dispatch (file:///app/node_modules/hono/dist/hono.js:20:7)",
].join("\n");

const NODE_FRAMES = [
  {
    platform: "node:javascript",
    filename: "file:///app/node_modules/hono/dist/hono.js",
    function: "dispatch",
    lineno: 20,
    colno: 7,
    in_app: false,
  },
  {
    platform: "node:javascript",
    filename: "file:///app/dist/index.js",
    function: "handler",
    lineno: 10,
    colno: 5,
    in_app: true,
  },
];

const exceptionValuesSchema = z.array(z.object({ value: z.string() }));

const captureEventSchema = z.object({
  api_key: z.string(),
  event: z.string(),
  distinct_id: z.string(),
  timestamp: z.iso.datetime(),
  properties: z.record(z.string(), z.unknown()),
});

type SentEvent = z.infer<typeof captureEventSchema>;

type Send = NonNullable<ErrorReporterConfig["send"]>;

interface Capture {
  send: ReturnType<typeof vi.fn<Send>>;
  urls(): string[];
  events(): SentEvent[];
  only(): SentEvent;
}

function capture(): Capture {
  const send = vi.fn<Send>().mockResolvedValue(undefined);

  function events(): SentEvent[] {
    return send.mock.calls.map(([, body]) => {
      const parsed = captureEventSchema.safeParse(JSON.parse(body));

      if (!parsed.success) {
        throw new Error(`sent body is not a capture event: ${parsed.error.message}`);
      }

      return parsed.data;
    });
  }

  return {
    send,
    urls: () => send.mock.calls.map(([url]) => url),
    events,
    only() {
      const all = events();
      expect(all).toHaveLength(1);
      const [event] = all;

      if (event === undefined) {
        throw new Error("expected one sent event");
      }

      return event;
    },
  };
}

function errorWithStack<E extends Error>(error: E, stack: string): E {
  error.stack = stack;
  return error;
}

function reporterConfig(
  send: Send,
  overrides: Partial<ErrorReporterConfig> = {},
): ErrorReporterConfig {
  return {
    key: KEY,
    service: "api",
    environment: "production",
    release: "3f2c1ab",
    platform: "node:javascript",
    send,
    ...overrides,
  };
}

function exceptionList(event: SentEvent): unknown {
  return event.properties.$exception_list;
}

function firstExceptionValue(event: SentEvent | undefined): string | undefined {
  return exceptionValuesSchema.parse(event?.properties.$exception_list)[0]?.value;
}

function expectClampedTo(sent: unknown, original: string): void {
  const value = z.string().parse(sent);

  if (original.length <= MAX_STRING_LENGTH) {
    expect(value).toBe(original);
  } else {
    expect(value).toHaveLength(MAX_STRING_LENGTH);
    expect(value.endsWith(TRUNCATION_MARK)).toBe(true);
    expect(original.startsWith(value.slice(0, -TRUNCATION_MARK.length))).toBe(true);
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("createErrorReporter reportError", () => {
  it("posts one $exception event with the scope, options and service context to PostHog's EU ingest", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(NOW));
    const sent = capture();
    const scope = new ErrorScope();
    scope.setTags({ request_id: "req_1", organization_id: "organization_9" });
    scope.setUser("user_1");
    scope.addBreadcrumb({ category: "db", message: "query", level: "info", data: { rows: 2 } });
    const reporter = createErrorReporter(
      reporterConfig(sent.send, {
        scope: () => scope,
        dynamicProperties: () => ({ $session_id: "session_1" }),
      }),
    );

    await reporter.reportError(errorWithStack(new Error("boom"), NODE_STACK), {
      tags: { cron: "organization-plan-pending-change", dropped: undefined },
      extra: { stage: "load", cause: new TypeError("bad input"), count: 3 },
    });

    expect(sent.urls()).toEqual([EU_INGEST_URL]);
    expect(DEFAULT_CAPTURE_URL).toBe(EU_INGEST_URL);
    expect(sent.only()).toEqual({
      api_key: KEY,
      event: "$exception",
      distinct_id: "user_1",
      timestamp: NOW,
      properties: {
        request_id: "req_1",
        organization_id: "organization_9",
        $session_id: "session_1",
        breadcrumbs: [
          { category: "db", message: "query", level: "info", data: { rows: 2 }, timestamp: NOW },
        ],
        environment: "production",
        release: "3f2c1ab",
        service: "api",
        $lib: expect.any(String),
        cron: "organization-plan-pending-change",
        stage: "load",
        cause: "bad input",
        count: 3,
        $exception_list: [
          {
            type: "Error",
            value: "boom",
            mechanism: { handled: true, synthetic: false },
            stacktrace: { type: "raw", frames: NODE_FRAMES },
          },
        ],
        $exception_level: "error",
      },
    });
  });

  it("sends a given fingerprint as PostHog's grouping override", async () => {
    const sent = capture();
    const reporter = createErrorReporter(reporterConfig(sent.send));

    await reporter.reportError(new Error("boom"), { fingerprint: "paddle_webhook_failed" });

    expect(sent.only().properties.$exception_fingerprint).toBe("paddle_webhook_failed");
  });

  it("leaves grouping to PostHog when no fingerprint is given", async () => {
    const sent = capture();
    const reporter = createErrorReporter(reporterConfig(sent.send));

    await reporter.reportError(new Error("boom"));

    expect(sent.only().properties).not.toHaveProperty("$exception_fingerprint");
  });

  it("carries the given level and an unhandled mechanism, and leaves out release and breadcrumbs it doesn't have", async () => {
    const sent = capture();
    const reporter = createErrorReporter(
      reporterConfig(sent.send, { release: undefined, scope: () => new ErrorScope() }),
    );

    await reporter.reportError(errorWithStack(new RangeError("too far"), NODE_STACK), {
      level: "fatal",
      handled: false,
    });

    const { properties } = sent.only();
    expect(properties).not.toHaveProperty("release");
    expect(properties).not.toHaveProperty("breadcrumbs");
    expect(properties.$exception_level).toBe("fatal");
    expect(exceptionList(sent.only())).toEqual([
      {
        type: "RangeError",
        value: "too far",
        mechanism: { handled: false, synthetic: false },
        stacktrace: { type: "raw", frames: NODE_FRAMES },
      },
    ]);
  });

  it("names an error with an empty name Error and sends no stacktrace when the stack has no frames", async () => {
    const sent = capture();
    const reporter = createErrorReporter(reporterConfig(sent.send));
    const error = errorWithStack(new Error("nameless"), "no frames here");
    error.name = "";

    await reporter.reportError(error);

    expect(exceptionList(sent.only())).toEqual([
      { type: "Error", value: "nameless", mechanism: { handled: true, synthetic: false } },
    ]);
  });

  it("sends the cause chain, newest first, up to 5 entries", async () => {
    const sent = capture();
    const reporter = createErrorReporter(reporterConfig(sent.send));
    let error = errorWithStack(new Error("cause 7"), "");

    for (let depth = 6; depth >= 1; depth -= 1) {
      error = errorWithStack(new Error(`cause ${depth}`, { cause: error }), "");
    }

    await reporter.reportError(error);

    expect(exceptionList(sent.only())).toEqual(
      [1, 2, 3, 4, 5].map((depth) => ({
        type: "Error",
        value: `cause ${depth}`,
        mechanism: { handled: true, synthetic: false },
      })),
    );
  });

  it("ends the cause chain at a thrown non-Error cause, sent as a synthetic entry", async () => {
    const sent = capture();
    const reporter = createErrorReporter(reporterConfig(sent.send));

    await reporter.reportError(errorWithStack(new Error("outer", { cause: "socket closed" }), ""));

    expect(exceptionList(sent.only())).toEqual([
      { type: "Error", value: "outer", mechanism: { handled: true, synthetic: false } },
      { type: "Error", value: "socket closed", mechanism: { handled: true, synthetic: true } },
    ]);
  });

  it.each([
    { thrown: "plain string", value: "plain string" },
    { thrown: { code: "E_FAIL", retry: false }, value: '{"code":"E_FAIL","retry":false}' },
    { thrown: 42, value: "42" },
    { thrown: null, value: "null" },
  ])("reports a thrown non-Error $thrown as one synthetic entry", async ({ thrown, value }) => {
    const sent = capture();
    const reporter = createErrorReporter(reporterConfig(sent.send));

    await reporter.reportError(thrown);

    expect(exceptionList(sent.only())).toEqual([
      { type: "Error", value, mechanism: { handled: true, synthetic: true } },
    ]);
  });

  it("reports a thrown cyclic object as a synthetic entry with a string value", async () => {
    const sent = capture();
    const reporter = createErrorReporter(reporterConfig(sent.send));
    const cyclic: Record<string, unknown> = { id: 1 };
    cyclic.self = cyclic;

    await reporter.reportError(cyclic);

    expect(exceptionList(sent.only())).toEqual([
      { type: "Error", value: expect.any(String), mechanism: { handled: true, synthetic: true } },
    ]);
  });

  it("turns extra values JSON can't encode into strings and keeps the rest", async () => {
    const sent = capture();
    const reporter = createErrorReporter(reporterConfig(sent.send));
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;

    await reporter.reportError(new Error("boom"), {
      extra: { big: 10n, cyclic, nested: { list: [1, "a"] }, missing: undefined },
    });

    const { properties } = sent.only();
    expect(properties.big).toBe("10");
    expect(properties.cyclic).toEqual(expect.any(String));
    expect(properties.nested).toEqual({ list: [1, "a"] });
    expect(properties.missing).toBeNull();
  });
});

describe("createErrorReporter string length", () => {
  const textArb = fc
    .record({
      unit: fc.string({ minLength: 1, maxLength: 8 }),
      length: fc.nat({ max: 3 * MAX_STRING_LENGTH }),
    })
    .map(({ unit, length }) => unit.repeat(length).slice(0, length));

  it("sends exception values and extra strings of up to 1024 characters whole, and cuts longer ones to 1024 ending in an ellipsis", async () => {
    await fc.assert(
      fc.asyncProperty(textArb, async (text) => {
        const bodies: string[] = [];
        const reporter = createErrorReporter(
          reporterConfig(async (_url, body) => {
            bodies.push(body);
          }),
        );

        await reporter.reportError(new Error(text), { extra: { detail: text } });
        await reporter.reportMessage(text);

        const [error, message] = bodies.map((body) => captureEventSchema.parse(JSON.parse(body)));
        expectClampedTo(firstExceptionValue(error), text);
        expectClampedTo(error?.properties.detail, text);
        expectClampedTo(firstExceptionValue(message), text);
      }),
      { examples: [["x".repeat(MAX_STRING_LENGTH)], ["x".repeat(MAX_STRING_LENGTH + 1)]] },
    );
  });
});

describe("createErrorReporter user link", () => {
  it("sends an anonymous id that stays the same across one reporter's reports and creates no person", async () => {
    const sent = capture();
    const reporter = createErrorReporter(reporterConfig(sent.send, { scope: () => undefined }));

    await reporter.reportError(new Error("first"));
    await reporter.reportMessage("second");
    await reporter.captureEvent("action_timing", { name: "action.hire" });

    const events = sent.events();
    expect(events).toHaveLength(3);
    const ids = new Set(events.map((event) => event.distinct_id));
    expect(ids.size).toBe(1);
    expect(z.uuid().safeParse([...ids][0]).success).toBe(true);

    for (const event of events) {
      expect(event.properties.$process_person_profile).toBe(false);
    }
  });

  it("gives each reporter its own anonymous id", async () => {
    const sent = capture();

    await createErrorReporter(reporterConfig(sent.send)).reportError(new Error("a"));
    await createErrorReporter(reporterConfig(sent.send)).reportError(new Error("b"));

    const [first, second] = sent.events();
    expect(first?.distinct_id).not.toBe(second?.distinct_id);
  });

  it("sends no email, name or person properties for a user, only the id as distinct_id", async () => {
    const sent = capture();
    const scope = new ErrorScope();
    scope.setUser("user_42");
    const reporter = createErrorReporter(reporterConfig(sent.send, { scope: () => scope }));

    await reporter.reportError(new Error("boom"));

    const event = sent.only();
    expect(event.distinct_id).toBe("user_42");
    expect(event.properties).not.toHaveProperty("$process_person_profile");

    for (const key of ["email", "name", "$set", "$set_once", "user", "user_id"]) {
      expect(event.properties).not.toHaveProperty(key);
    }
  });

  it("sends no person-identifying properties without a user", async () => {
    const sent = capture();
    const reporter = createErrorReporter(reporterConfig(sent.send));

    await reporter.reportError(new Error("boom"));

    const { properties } = sent.only();

    for (const key of ["email", "name", "$set", "$set_once", "user", "user_id"]) {
      expect(properties).not.toHaveProperty(key);
    }
  });
});

describe("createErrorReporter reportMessage and captureEvent", () => {
  it("reports a message as a synthetic handled entry at level info by default", async () => {
    const sent = capture();
    const reporter = createErrorReporter(reporterConfig(sent.send));

    await reporter.reportMessage("quota nearly used", undefined, { extra: { used: 95 } });

    const event = sent.only();
    expect(event.event).toBe("$exception");
    expect(event.properties.$exception_level).toBe("info");
    expect(event.properties.used).toBe(95);
    expect(exceptionList(event)).toEqual([
      {
        type: expect.any(String),
        value: "quota nearly used",
        mechanism: { handled: true, synthetic: true },
      },
    ]);
  });

  it("reports a message at the given level", async () => {
    const sent = capture();
    const reporter = createErrorReporter(reporterConfig(sent.send));

    await reporter.reportMessage("disk low", "warning");

    expect(sent.only().properties.$exception_level).toBe("warning");
  });

  it("sends a named event with the base properties and its own", async () => {
    const sent = capture();
    const scope = new ErrorScope();
    scope.setTag("worker", "api");
    const reporter = createErrorReporter(
      reporterConfig(sent.send, {
        service: "web",
        environment: "staging",
        platform: "web:javascript",
        captureUrl: "/rx/i/v0/e",
        scope: () => scope,
        dynamicProperties: () => undefined,
      }),
    );

    await reporter.captureEvent("organization_open_timing", {
      name: "organization.open",
      duration_ms: 120,
    });

    expect(sent.urls()).toEqual(["/rx/i/v0/e"]);
    const event = sent.only();
    expect(event.event).toBe("organization_open_timing");
    expect(event.properties).toEqual({
      worker: "api",
      environment: "staging",
      release: "3f2c1ab",
      service: "web",
      $lib: expect.any(String),
      name: "organization.open",
      duration_ms: 120,
      $process_person_profile: false,
    });
  });
});

describe("createErrorReporter never blocks or throws", () => {
  it.each([undefined, ""])("sends nothing without a key (%j) and still resolves", async (key) => {
    const sent = capture();
    const reporter = createErrorReporter(reporterConfig(sent.send, { key }));

    await expect(reporter.reportError(new Error("boom"))).resolves.toBeUndefined();
    await expect(reporter.reportMessage("note")).resolves.toBeUndefined();
    await expect(reporter.captureEvent("action_timing", {})).resolves.toBeUndefined();
    expect(sent.send).not.toHaveBeenCalled();
  });

  it("resolves when the send rejects", async () => {
    const send = vi.fn<Send>().mockRejectedValue(new TypeError("fetch failed"));
    const reporter = createErrorReporter(reporterConfig(send));

    await expect(reporter.reportError(new Error("boom"))).resolves.toBeUndefined();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("drops the report and resolves when building the event throws", async () => {
    const sent = capture();
    const reporter = createErrorReporter(reporterConfig(sent.send));
    const extra = Object.defineProperty({}, "explodes", {
      enumerable: true,
      get() {
        throw new Error("getter failed");
      },
    });

    await expect(reporter.reportError(new Error("boom"), { extra })).resolves.toBeUndefined();
    expect(sent.send).not.toHaveBeenCalled();
  });

  it("still sends and resolves when hold throws", async () => {
    const sent = capture();
    const hold = vi.fn<(promise: Promise<void>) => void>(() => {
      throw new Error("no request context");
    });
    const reporter = createErrorReporter(reporterConfig(sent.send, { hold }));

    await expect(reporter.reportError(new Error("boom"))).resolves.toBeUndefined();
    expect(sent.events()).toHaveLength(1);
  });

  it("hands hold the send promise, which settles only once the send does", async () => {
    const sendResult = Promise.withResolvers<unknown>();
    const send = vi.fn<Send>(() => sendResult.promise);
    const hold = vi.fn<(promise: Promise<void>) => void>();
    const reporter = createErrorReporter(reporterConfig(send, { hold }));

    const returned = reporter.reportError(new Error("boom"));

    expect(hold).toHaveBeenCalledTimes(1);
    const held = hold.mock.calls[0]?.[0];
    expect(held).toBe(returned);
    let settled = false;
    void returned.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    sendResult.resolve(undefined);
    await returned;
    expect(settled).toBe(true);
  });

  it("posts with fetch and keepalive when no send is given", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null));
    vi.stubGlobal("fetch", fetchMock);
    const reporter = createErrorReporter({ ...reporterConfig(vi.fn<Send>()), send: undefined });

    await reporter.reportError(new Error("boom"));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(EU_INGEST_URL);
    expect(init?.method).toBe("POST");
    expect(init?.keepalive).toBe(true);
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    expect(captureEventSchema.safeParse(body).success).toBe(true);
  });
});

describe("createErrorReporter console logging", () => {
  let consoleError: MockInstance<Console["error"]>;

  beforeEach(() => {
    consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("logs reports to the console in development by default, even without a key", async () => {
    const reporter = createErrorReporter(
      reporterConfig(vi.fn<Send>(), { key: undefined, environment: "development" }),
    );
    const error = new Error("dev boom");

    await reporter.reportError(error);
    await reporter.reportMessage("dev note");

    expect(consoleError.mock.calls).toEqual([[error], ["dev note"]]);
  });

  it("doesn't log outside development by default", async () => {
    const reporter = createErrorReporter(reporterConfig(capture().send));

    await reporter.reportError(new Error("prod boom"));
    await reporter.reportMessage("prod note");

    expect(consoleError).not.toHaveBeenCalled();
  });

  it("logs outside development when logToConsole is set", async () => {
    const reporter = createErrorReporter(reporterConfig(capture().send, { logToConsole: true }));

    await reporter.reportMessage("forced note");

    expect(consoleError.mock.calls).toEqual([["forced note"]]);
  });
});
