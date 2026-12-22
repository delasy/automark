import { createErrorReporter } from "@automark/shared/error-tracking";
import { time } from "@automark/shared/time";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Instrumentation } from "next";
import { clientEnv } from "./env/client";
import { startErrorReporting } from "./lib/error-reporting";

const UNHELD_REPORT_WAIT_MS = time.ONE_SECOND;

const settings = {
  environment: clientEnv.NEXT_PUBLIC_APP_ENV,
  key: clientEnv.NEXT_PUBLIC_POSTHOG_KEY,
  release: clientEnv.NEXT_PUBLIC_RELEASE,
};

const requestErrorReporter = createErrorReporter({
  ...settings,
  platform: "node:javascript",
  service: "web",
});

function holdPastResponse(promise: Promise<void>): boolean {
  try {
    getCloudflareContext().ctx.waitUntil(promise);
    return true;
  } catch {
    return false;
  }
}

async function waitAtMost(promise: Promise<void>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const elapsed = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms);
  });

  try {
    await Promise.race([promise, elapsed]);
  } finally {
    clearTimeout(timer);
  }
}

export function register(): void {
  startErrorReporting({ ...settings, hold: holdPastResponse });
}

function errorDigest(err: unknown): string | undefined {
  return typeof err === "object" && err !== null && "digest" in err
    ? String(err.digest)
    : undefined;
}

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const sent = requestErrorReporter.reportError(err, {
    extra: {
      digest: errorDigest(err),
      method: request.method,
      routePath: context.routePath,
      routeType: context.routeType,
    },
    handled: false,
  });

  if (!holdPastResponse(sent)) {
    await waitAtMost(sent, UNHELD_REPORT_WAIT_MS);
  }
};
