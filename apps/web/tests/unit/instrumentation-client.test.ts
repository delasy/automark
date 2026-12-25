import { createClient } from "@huglead/rpc";
import { httpStatus, time } from "@huglead/shared/constants";
import fc from "fast-check";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { REQUEST_ID_HEADER, unwrapJson } from "../../src/lib/api-response";

interface PosthogSession {
  sessionId: string | undefined;
}

const { analytics, clock, page, sendReport } = vi.hoisted(() => {
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.huglead.test");
  vi.stubEnv("NEXT_PUBLIC_APP_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://huglead.test");
  vi.stubEnv("NEXT_PUBLIC_CDN_URL", "https://cdn.huglead.test");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test");
  vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "turnstile-site-key");

  const target = new EventTarget();
  const send = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() =>
    Promise.resolve(new Response(null)),
  );

  const now = { ms: 0 };
  const posthog: PosthogSession = { sessionId: undefined };

  vi.stubGlobal("window", target);
  vi.stubGlobal("fetch", send);
  vi.stubGlobal("performance", { now: () => now.ms });

  return { analytics: posthog, clock: now, page: target, sendReport: send };
});

vi.mock(import("../../src/lib/analytics"), async (importOriginal) => ({
  ...(await importOriginal()),
  analyticsSessionId: () => analytics.sessionId,
}));

await import("../../src/instrumentation-client");

const reportSchema = z.object({
  distinct_id: z.string(),
  event: z.string(),
  properties: z.looseObject({
    $exception_list: z.array(
      z.object({
        mechanism: z.object({ handled: z.boolean() }),
        type: z.string(),
        value: z.string(),
      }),
    ),
    $process_person_profile: z.boolean().optional(),
    $session_id: z.string().optional(),
    request_id: z.string().optional(),
    service: z.string(),
  }),
});

type Report = z.infer<typeof reportSchema>;

async function failedCall(response: Response): Promise<unknown> {
  const client = createClient("https://api.huglead.test", {
    fetch: () => Promise.resolve(response),
  });

  return unwrapJson(() => client.api.organizations.$get(), "fallback").then(
    () => {
      throw new Error("the call was expected to fail");
    },
    (err: unknown) => err,
  );
}

function throwUncaught(error: unknown): void {
  page.dispatchEvent(Object.assign(new Event("error"), { error, message: "Uncaught" }));
}

function rejectUnhandled(reason: unknown): void {
  page.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason }));
}

function onlyReport(): Report {
  expect(sendReport).toHaveBeenCalledOnce();
  const [call] = sendReport.mock.calls;

  if (call === undefined) {
    throw new Error("nothing was reported");
  }

  const [url, init] = call;
  expect(url).toBe("/rx/i/v0/e");
  expect(init).toMatchObject({ credentials: "omit", keepalive: true, method: "POST" });

  return reportSchema.parse(JSON.parse(z.string().parse(init.body)));
}

function outwaitReportLimits(): void {
  clock.ms += time.TWO_MINUTES;
}

beforeEach(() => {
  analytics.sessionId = undefined;
  outwaitReportLimits();
  sendReport.mockClear();
});

describe("uncaught browser errors", () => {
  it("are sent to the /rx proxy without cookies as unhandled web exceptions", () => {
    throwUncaught(new TypeError("x is not a function"));

    const report = onlyReport();
    expect(report.event).toBe("$exception");
    expect(report.properties.service).toBe("web");
    expect(report.properties.$process_person_profile).toBe(false);
    expect(report.properties.$exception_list[0]).toMatchObject({
      mechanism: { handled: false },
      type: "TypeError",
      value: "x is not a function",
    });
  });

  it("include unhandled promise rejections", () => {
    rejectUnhandled(new RangeError("out of range"));

    expect(onlyReport().properties.$exception_list[0]).toMatchObject({
      mechanism: { handled: false },
      type: "RangeError",
    });
  });

  it("link to the running posthog-js session", () => {
    analytics.sessionId = "session-1";

    throwUncaught(new TypeError("x is not a function"));

    expect(onlyReport().properties.$session_id).toBe("session-1");
  });

  it("report the event's message when it carries no error", () => {
    throwUncaught(undefined);

    expect(onlyReport().properties.$exception_list[0]?.value).toBe("Uncaught");
  });

  it("skip errors a browser extension threw", () => {
    const err = new Error("boom");
    err.stack = "Error: boom\n    at run (chrome-extension://abc/content.js:1:2)";

    throwUncaught(err);

    expect(sendReport).not.toHaveBeenCalled();
  });
});

describe("browser exceptions about a failed api call", () => {
  it("are tagged with the failed response's X-Request-Id", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.stringMatching(/^[\w=-]{1,255}$/),
        fc.constantFrom(403, 404, 500, 503),
        async (requestId, status) => {
          outwaitReportLimits();
          sendReport.mockClear();
          rejectUnhandled(
            await failedCall(
              new Response(JSON.stringify({ success: false, message: "FORBIDDEN" }), {
                headers: { [REQUEST_ID_HEADER]: requestId },
                status,
              }),
            ),
          );

          expect(onlyReport().properties.request_id).toBe(requestId);
        },
      ),
    );
  });

  it("carry no request id tag when the failed response had no X-Request-Id", async () => {
    rejectUnhandled(
      await failedCall(new Response(null, { status: httpStatus.INTERNAL_SERVER_ERROR })),
    );

    expect(onlyReport().properties.request_id).toBeUndefined();
  });

  it("carry no request id tag for a network failure", () => {
    rejectUnhandled(new TypeError("Failed to fetch"));

    expect(onlyReport().properties.request_id).toBeUndefined();
  });
});
