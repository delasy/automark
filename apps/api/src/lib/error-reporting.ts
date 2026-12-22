import {
  type BreadcrumbInput,
  type ErrorLevel,
  type ErrorScope,
  type ErrorTags,
  type ReportOptions,
  createErrorReporter,
} from "@automark/shared/error-tracking";
import { createAsyncErrorScopes } from "@automark/shared/error-tracking/async";
import { waitUntil } from "cloudflare:workers";
import { env } from "../env.js";

const scopes = createAsyncErrorScopes();

function holdInvocation(promise: Promise<void>): void {
  try {
    waitUntil(promise);
  } catch {
    // No invocation context, as at module scope: the report still sends, just unheld.
  }
}

const reporter = createErrorReporter({
  key: env.POSTHOG_KEY,
  service: "api",
  environment: env.APP_ENV,
  release: env.RELEASE,
  platform: "node:javascript",
  scope: () => scopes.current(),
  hold: holdInvocation,
});

export type { ErrorScope, ReportOptions };

export function reportError(error: unknown, options?: ReportOptions): void {
  void reporter.reportError(error, options);
}

export function reportMessage(message: string, level?: ErrorLevel, options?: ReportOptions): void {
  void reporter.reportMessage(message, level, options);
}

export function withErrorScope<T>(callback: (scope: ErrorScope) => T): T {
  return scopes.run(callback);
}

export function setErrorTags(tags: ErrorTags): void {
  scopes.current()?.setTags(tags);
}

export function addBreadcrumb(breadcrumb: BreadcrumbInput): void {
  scopes.current()?.addBreadcrumb(breadcrumb);
}
