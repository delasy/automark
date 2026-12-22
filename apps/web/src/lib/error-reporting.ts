import {
  createErrorReporter,
  type ErrorEnvironment,
  type ErrorLevel,
  type ErrorReporter,
  type ErrorReporterConfig,
  ErrorScope,
  isBrowserNoiseError,
  type ReportOptions,
} from "@automark/shared/error-tracking";
import { time } from "@automark/shared/time";
import * as z from "zod";

export interface BrowserReporting {
  captureUrl: string;
  sessionId: () => string | undefined;
}

export interface ErrorReportingSettings {
  browser?: BrowserReporting;
  environment: ErrorEnvironment;
  hold?: ErrorReporterConfig["hold"];
  key: string | undefined;
  release?: string | undefined;
}

type ReportGate = (key: string) => boolean;

interface StartedReporting {
  gate: ReportGate | undefined;
  reporter: ErrorReporter;
}

const SESSION_ID_PROPERTY = "$session_id";

const DUPLICATE_WINDOW_MS = time.FIVE_SECONDS;

const REPORT_BURST = 10;

const REPORT_REFILL_MS = time.TEN_SECONDS;

const KEEPALIVE_BUDGET_BYTES = 60_000;

const utf8 = new TextEncoder();

const requestIdSchema = z.object({ requestId: z.string() });

const pageScope = new ErrorScope();

let started: StartedReporting | null = null;

let keepaliveBytesInFlight = 0;

async function sendWithoutCookies(url: string, body: string): Promise<Response> {
  const bytes = utf8.encode(body).byteLength;
  const keepalive = keepaliveBytesInFlight + bytes <= KEEPALIVE_BUDGET_BYTES;

  if (keepalive) {
    keepaliveBytesInFlight += bytes;
  }

  try {
    return await fetch(url, {
      body,
      credentials: "omit",
      headers: { "Content-Type": "application/json" },
      keepalive,
      method: "POST",
    });
  } finally {
    if (keepalive) {
      keepaliveBytesInFlight -= bytes;
    }
  }
}

function createReportGate(): ReportGate {
  const sentAt = new Map<string, number>();
  let tokens = REPORT_BURST;
  let refilledAt = performance.now();

  return (key) => {
    const now = performance.now();

    for (const [sentKey, at] of sentAt) {
      if (now - at >= DUPLICATE_WINDOW_MS) {
        sentAt.delete(sentKey);
      }
    }

    tokens = Math.min(REPORT_BURST, tokens + (now - refilledAt) / REPORT_REFILL_MS);
    refilledAt = now;

    if (sentAt.has(key) || tokens < 1) {
      return false;
    }

    tokens -= 1;
    sentAt.set(key, now);

    return true;
  };
}

function reportKey(err: unknown): string {
  if (err instanceof Error) {
    return `${err.name}: ${err.message}`;
  }

  return typeof err === "string" ? err : Object.prototype.toString.call(err);
}

function admits(reporting: StartedReporting, key: string): boolean {
  return reporting.gate === undefined || reporting.gate(key);
}

function runtimeConfig(
  browser: BrowserReporting | undefined,
): Pick<ErrorReporterConfig, "captureUrl" | "dynamicProperties" | "platform" | "send"> {
  if (browser === undefined) {
    return { platform: "node:javascript" };
  }

  return {
    captureUrl: browser.captureUrl,
    dynamicProperties: () => {
      const sessionId = browser.sessionId();

      return sessionId === undefined ? undefined : { [SESSION_ID_PROPERTY]: sessionId };
    },
    platform: "web:javascript",
    send: sendWithoutCookies,
  };
}

export function startErrorReporting({
  browser,
  environment,
  hold,
  key,
  release,
}: ErrorReportingSettings): void {
  started = {
    gate: browser === undefined ? undefined : createReportGate(),
    reporter: createErrorReporter({
      ...runtimeConfig(browser),
      environment,
      hold,
      key,
      release,
      scope: () => pageScope,
      service: "web",
    }),
  };
}

function withRequestId(
  err: unknown,
  options: ReportOptions | undefined,
): ReportOptions | undefined {
  const parsed = requestIdSchema.safeParse(err);

  if (!parsed.success) {
    return options;
  }

  return { ...options, tags: { ...options?.tags, request_id: parsed.data.requestId } };
}

export function reportError(err: unknown, options?: ReportOptions): void {
  if (started !== null && !isBrowserNoiseError(err) && admits(started, reportKey(err))) {
    void started.reporter.reportError(err, withRequestId(err, options));
  }
}

export function reportMessage(message: string, level?: ErrorLevel, options?: ReportOptions): void {
  if (started !== null && admits(started, message)) {
    void started.reporter.reportMessage(message, level, options);
  }
}

export function setErrorUser(userId: string | null): void {
  pageScope.setUser(userId);
}

function reportUncaught(err: unknown): void {
  reportError(err, { handled: false });
}

export function installGlobalErrorHandlers(target: Window): void {
  target.addEventListener("error", (event) => {
    reportUncaught(event.error ?? event.message);
  });
  target.addEventListener("unhandledrejection", (event) => {
    reportUncaught(event.reason);
  });
}
