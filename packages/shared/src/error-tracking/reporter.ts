import { posthogConfig } from "../constants/analytics.constant.js";
import { type ErrorLevel, ErrorScope, type ErrorTags } from "./scope.js";
import {
  type ErrorPlatform,
  type ExceptionFrame,
  parseStackFrames,
  toExceptionFrames,
} from "./stack.js";

export type ErrorService = "web" | "api" | "scripts";

export const ERROR_ENVIRONMENTS = ["development", "staging", "production"] as const;

export type ErrorEnvironment = (typeof ERROR_ENVIRONMENTS)[number];

export type ErrorExtra = Readonly<Record<string, unknown>>;

export interface ReportOptions {
  extra?: ErrorExtra;
  tags?: ErrorTags;
  level?: ErrorLevel;
  handled?: boolean;
  fingerprint?: string;
}

export interface ExceptionEntry {
  type: string;
  value: string;
  mechanism: { handled: boolean; synthetic: boolean };
  stacktrace?: { type: "raw"; frames: ExceptionFrame[] };
}

export interface CaptureEvent {
  api_key: string;
  event: string;
  distinct_id: string;
  timestamp: string;
  properties: Record<string, unknown>;
}

export interface ErrorReporterConfig {
  key: string | undefined;
  service: ErrorService;
  environment: ErrorEnvironment;
  release?: string | undefined;
  platform: ErrorPlatform;
  captureUrl?: string;
  scope?: () => ErrorScope | undefined;
  dynamicProperties?: () => Record<string, unknown> | undefined;
  hold?: (promise: Promise<void>) => void;
  send?: (url: string, body: string) => Promise<unknown>;
  logToConsole?: boolean;
}

export interface ErrorReporter {
  reportError(error: unknown, options?: ReportOptions): Promise<void>;
  reportMessage(message: string, level?: ErrorLevel, options?: ReportOptions): Promise<void>;
  captureEvent(event: string, properties: Record<string, unknown>): Promise<void>;
}

export const DEFAULT_CAPTURE_URL = `https://${posthogConfig.INGEST_HOST}/i/v0/e/`;

const MAX_CAUSE_DEPTH = 5;

const MAX_STRING_LENGTH = 1024;

const TRUNCATION_MARK = "…";

const LIB_NAME = "automark-error-tracking";

function clampString(text: string): string {
  return text.length <= MAX_STRING_LENGTH
    ? text
    : `${text.slice(0, MAX_STRING_LENGTH - TRUNCATION_MARK.length)}${TRUNCATION_MARK}`;
}

function errorType(error: Error): string {
  return error.name === "" ? "Error" : error.name;
}

function exceptionEntry(error: unknown, platform: ErrorPlatform, handled: boolean): ExceptionEntry {
  if (error instanceof Error) {
    const frames = toExceptionFrames(parseStackFrames(error.stack), platform);

    return {
      type: errorType(error),
      value: clampString(error.message),
      mechanism: { handled, synthetic: false },
      ...(frames.length > 0 ? { stacktrace: { type: "raw", frames } } : {}),
    };
  }

  return {
    type: "Error",
    value: clampString(typeof error === "string" ? error : safeString(error)),
    mechanism: { handled, synthetic: true },
  };
}

function safeString(value: unknown): string {
  try {
    return typeof value === "object" && value !== null ? JSON.stringify(value) : String(value);
  } catch {
    return Object.prototype.toString.call(value);
  }
}

export function buildExceptionList(
  error: unknown,
  platform: ErrorPlatform,
  handled = true,
): ExceptionEntry[] {
  const list: ExceptionEntry[] = [];
  let current: unknown = error;

  while (current !== undefined && list.length < MAX_CAUSE_DEPTH) {
    list.push(exceptionEntry(current, platform, handled));
    current = current instanceof Error ? current.cause : undefined;
  }

  return list;
}

function jsonSafe(value: unknown): unknown {
  try {
    return JSON.parse(JSON.stringify(value) ?? "null");
  } catch {
    return safeString(value);
  }
}

function propertyValue(value: unknown): unknown {
  const safe = value instanceof Error ? value.message : jsonSafe(value);

  return typeof safe === "string" ? clampString(safe) : safe;
}

function jsonSafeRecord(record: ErrorExtra | undefined): Record<string, unknown> {
  if (record === undefined) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [key, propertyValue(value)]),
  );
}

function definedTags(tags: ErrorTags | undefined): Record<string, string> {
  if (tags === undefined) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(tags).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
}

function randomId(): string {
  return crypto.randomUUID();
}

async function defaultSend(url: string, body: string): Promise<unknown> {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  });
}

export function createErrorReporter(config: ErrorReporterConfig): ErrorReporter {
  let anonymousId: string | undefined;
  const key = config.key === "" ? undefined : config.key;
  const captureUrl = config.captureUrl ?? DEFAULT_CAPTURE_URL;
  const send = config.send ?? defaultSend;
  const logToConsole = config.logToConsole ?? config.environment === "development";

  function baseProperties(): Record<string, unknown> {
    const scope = config.scope?.();
    const breadcrumbs = scope?.getBreadcrumbs() ?? [];

    return {
      ...(scope === undefined ? {} : scope.getTags()),
      ...(config.dynamicProperties?.() ?? {}),
      ...(breadcrumbs.length > 0 ? { breadcrumbs: jsonSafe(breadcrumbs) } : {}),
      environment: config.environment,
      ...(config.release === undefined ? {} : { release: config.release }),
      service: config.service,
      $lib: LIB_NAME,
    };
  }

  function buildEvent(
    key: string,
    event: string,
    properties: Record<string, unknown>,
  ): CaptureEvent {
    const userId = config.scope?.()?.getUserId();

    return {
      api_key: key,
      event,
      distinct_id: userId ?? (anonymousId ??= randomId()),
      timestamp: new Date().toISOString(),
      properties:
        userId === undefined ? { ...properties, $process_person_profile: false } : properties,
    };
  }

  async function post(event: CaptureEvent): Promise<void> {
    try {
      await send(captureUrl, JSON.stringify(event));
    } catch {
      // Reporting is best effort: a network failure must never reach the reporting code.
    }
  }

  function dispatch(
    key: string | undefined,
    event: string,
    properties: () => Record<string, unknown>,
  ): Promise<void> {
    let promise: Promise<void>;

    try {
      promise = key === undefined ? Promise.resolve() : post(buildEvent(key, event, properties()));
    } catch {
      promise = Promise.resolve();
    }

    try {
      config.hold?.(promise);
    } catch {
      // No invocation to hold (e.g. outside a request): the send still runs on its own.
    }

    return promise;
  }

  function exceptionProperties(
    list: ExceptionEntry[],
    level: ErrorLevel,
    options: ReportOptions | undefined,
  ): Record<string, unknown> {
    return {
      ...baseProperties(),
      ...definedTags(options?.tags),
      ...jsonSafeRecord(options?.extra),
      $exception_list: list,
      $exception_level: level,
      ...(options?.fingerprint === undefined
        ? {}
        : { $exception_fingerprint: options.fingerprint }),
    };
  }

  return {
    reportError(error, options) {
      const level = options?.level ?? "error";

      if (logToConsole) {
        console.error(error);
      }

      return dispatch(key, "$exception", () =>
        exceptionProperties(
          buildExceptionList(error, config.platform, options?.handled ?? true),
          level,
          options,
        ),
      );
    },

    reportMessage(message, level = "info", options) {
      if (logToConsole) {
        console.error(message);
      }

      return dispatch(key, "$exception", () =>
        exceptionProperties(
          [
            {
              type: "Message",
              value: clampString(message),
              mechanism: { handled: true, synthetic: true },
            },
          ],
          level,
          options,
        ),
      );
    },

    captureEvent(event, properties) {
      return dispatch(key, event, () => ({
        ...baseProperties(),
        ...jsonSafeRecord(properties),
      }));
    },
  };
}
