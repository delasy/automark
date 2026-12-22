import { time } from "@automark/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import type { ErrorReportingSettings } from "../../src/lib/error-reporting";

const SERVER: ErrorReportingSettings = { environment: "production", key: "phc_test" };

const BROWSER: ErrorReportingSettings = {
  ...SERVER,
  browser: { captureUrl: "/rx/i/v0/e", sessionId: () => undefined },
};

const KEEPALIVE_BUDGET_BYTES = 60_000;

const eventSchema = z.object({
  distinct_id: z.string(),
  event: z.string(),
  properties: z.record(z.string(), z.unknown()),
});

type SentEvent = z.infer<typeof eventSchema>;

interface SentReport {
  bytes: number;
  event: SentEvent;
  keepalive: boolean | undefined;
  url: string;
}

const sendReport = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

const clock = { now: 0 };

async function loadReporter(
  settings: ErrorReportingSettings | null,
): Promise<typeof import("../../src/lib/error-reporting")> {
  vi.resetModules();
  const reporter = await import("../../src/lib/error-reporting");

  if (settings !== null) {
    reporter.startErrorReporting(settings);
  }

  return reporter;
}

function sent(): SentReport[] {
  return sendReport.mock.calls.map(([url, init]) => {
    const body = z.string().parse(init.body);

    return {
      bytes: new TextEncoder().encode(body).byteLength,
      event: eventSchema.parse(JSON.parse(body)),
      keepalive: init.keepalive,
      url,
    };
  });
}

function onlySent(): SentReport {
  const [first, ...rest] = sent();

  if (first === undefined || rest.length > 0) {
    throw new Error("expected exactly one report");
  }

  return first;
}

function sentMessages(): unknown[] {
  return sent().map(({ event }) => {
    const [exception] = z
      .array(z.object({ value: z.string() }))
      .parse(event.properties["$exception_list"]);

    return exception?.value;
  });
}

function bulkyExtra(fields: number): Record<string, string> {
  return Object.fromEntries(
    Array.from({ length: fields }, (_, index) => [`field_${String(index).padStart(5, "0")}`, "x"]),
  );
}

async function settle(): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

beforeEach(() => {
  clock.now = 0;
  sendReport.mockReset();
  sendReport.mockResolvedValue(new Response(null));
  vi.stubGlobal("fetch", sendReport);
  vi.stubGlobal("performance", { now: () => clock.now });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the web error reporter in the browser", () => {
  it("links a report to the posthog-js session and the signed-in user by id only", async () => {
    const reporter = await loadReporter({
      ...BROWSER,
      browser: { captureUrl: "/rx/i/v0/e", sessionId: () => "session-1" },
    });

    reporter.setErrorUser("user-1");
    reporter.reportMessage("Attachment count limit reached", "info", { extra: { limit: 10 } });

    const { event, url } = onlySent();
    expect(url).toBe("/rx/i/v0/e");
    expect(event.distinct_id).toBe("user-1");
    expect(event.properties).toMatchObject({
      $exception_level: "info",
      $session_id: "session-1",
      environment: "production",
      limit: 10,
      service: "web",
    });
    expect(event.properties).not.toHaveProperty("$process_person_profile");
  });

  it("goes back to anonymous once the user signs out", async () => {
    const reporter = await loadReporter(BROWSER);

    reporter.setErrorUser("user-1");
    reporter.setErrorUser(null);
    reporter.reportError(new Error("boom"));

    const { event } = onlySent();
    expect(event.distinct_id).not.toBe("user-1");
    expect(event.properties).toMatchObject({ $process_person_profile: false });
    expect(event.properties).not.toHaveProperty("$session_id");
  });

  it("keeps the caller's tags beside the failed response's request id", async () => {
    const reporter = await loadReporter(BROWSER);

    reporter.reportError(Object.assign(new Error("FORBIDDEN"), { requestId: "req_1" }), {
      tags: { optional_widget: "plan-card" },
    });

    expect(onlySent().event.properties).toMatchObject({
      optional_widget: "plan-card",
      request_id: "req_1",
    });
  });

  it("sends nothing before it is started", async () => {
    const reporter = await loadReporter(null);

    reporter.reportError(new Error("boom"));
    reporter.reportMessage("limit reached");

    expect(sendReport).not.toHaveBeenCalled();
  });

  it("sends nothing without a PostHog key", async () => {
    const reporter = await loadReporter({ ...BROWSER, key: undefined });

    reporter.reportError(new Error("boom"));

    expect(sendReport).not.toHaveBeenCalled();
  });
});

describe("the browser's report limits", () => {
  it("sends the same error once within 5 s, and again once the window has passed", async () => {
    const reporter = await loadReporter(BROWSER);

    reporter.reportError(new TypeError("x is not a function"));
    reporter.reportError(new RangeError("x is not a function"));
    clock.now = time.FIVE_SECONDS - 1;
    reporter.reportError(new TypeError("x is not a function"));
    reporter.reportMessage("Attachment count limit reached");
    reporter.reportMessage("Attachment count limit reached");
    clock.now = time.FIVE_SECONDS;
    reporter.reportError(new TypeError("x is not a function"));

    expect(sentMessages()).toEqual([
      "x is not a function",
      "x is not a function",
      "Attachment count limit reached",
      "x is not a function",
    ]);
  });

  it("keys a thrown string by its text and a thrown object by its kind", async () => {
    const reporter = await loadReporter(BROWSER);

    reporter.reportError("Uncaught");
    reporter.reportError("Uncaught");
    reporter.reportError("Script failed");
    reporter.reportError({ code: 1 });
    reporter.reportError({ code: 2 });

    expect(sentMessages()).toEqual(["Uncaught", "Script failed", '{"code":1}']);
  });

  it("sends a burst of 10 reports, then one more per 10 s", async () => {
    const reporter = await loadReporter(BROWSER);
    const burst = (label: string) => {
      for (let index = 0; index < 12; index += 1) {
        reporter.reportError(new Error(`${label} ${index}`));
      }
    };

    burst("first");
    clock.now = time.TEN_SECONDS;
    burst("second");

    expect(sentMessages()).toEqual([
      ...Array.from({ length: 10 }, (_, index) => `first ${index}`),
      "second 0",
    ]);
  });

  it("does not limit the server, where one isolate serves every visitor", async () => {
    const reporter = await loadReporter(SERVER);

    for (let index = 0; index < 12; index += 1) {
      reporter.reportError(new Error("render failed"));
    }

    expect(sendReport).toHaveBeenCalledTimes(12);
  });
});

describe("the browser's keepalive budget", () => {
  it("sends keepalive only while in-flight keepalive bodies stay within 60 000 bytes", async () => {
    const firstAnswer = Promise.withResolvers<Response>();
    sendReport.mockReturnValueOnce(firstAnswer.promise);
    const reporter = await loadReporter(BROWSER);

    reporter.reportError(new Error("first"), { extra: bulkyExtra(2000) });
    reporter.reportError(new Error("second"), { extra: bulkyExtra(2000) });
    firstAnswer.resolve(new Response(null));
    await settle();
    reporter.reportError(new Error("third"), { extra: bulkyExtra(2000) });

    const [first, second, third] = sent();
    expect(first?.bytes).toBeLessThan(KEEPALIVE_BUDGET_BYTES);
    expect((first?.bytes ?? 0) + (second?.bytes ?? 0)).toBeGreaterThan(KEEPALIVE_BUDGET_BYTES);
    expect([first?.keepalive, second?.keepalive, third?.keepalive]).toEqual([true, false, true]);
  });

  it("sends a report bigger than the budget as a plain fetch", async () => {
    const reporter = await loadReporter(BROWSER);

    reporter.reportError(new Error("huge"), { extra: bulkyExtra(5000) });

    const report = onlySent();
    expect(report.bytes).toBeGreaterThan(KEEPALIVE_BUDGET_BYTES);
    expect(report.keepalive).toBe(false);
  });
});

describe("the web error reporter on the server", () => {
  it("posts node exceptions straight to PostHog's EU ingest", async () => {
    const reporter = await loadReporter(SERVER);

    reporter.reportError(new Error("render failed"));

    const { event, url } = onlySent();
    expect(url).toBe("https://eu.i.posthog.com/i/v0/e/");
    expect(JSON.stringify(event.properties)).toContain("node:javascript");
  });

  it("hands each send to the hold it was started with", async () => {
    const held: Array<Promise<void>> = [];
    const reporter = await loadReporter({ ...SERVER, hold: (promise) => held.push(promise) });

    reporter.reportError(new Error("guard failed"));

    expect(held).toHaveLength(1);
    await expect(held[0]).resolves.toBeUndefined();
    expect(sendReport).toHaveBeenCalledOnce();
  });
});
