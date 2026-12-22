import {
  posthogConfig,
  type ServerAnalyticsEventName,
  type ServerAnalyticsEventProperties,
  time,
} from "@automark/shared/constants";
import { env } from "../env.js";
import { runInBackground } from "./background.js";

const CAPTURE_URL = `https://${posthogConfig.INGEST_HOST}/i/v0/e/`;
const CAPTURE_TIMEOUT_MS = 5 * time.ONE_SECOND;
const CAPTURE_PHASE = "posthog_capture";

export interface PosthogCapture<E extends ServerAnalyticsEventName> {
  distinctId: string;
  uuid: string;
  timestamp: Date;
  properties: ServerAnalyticsEventProperties[E];
}

export type ResolvePosthogCapture<E extends ServerAnalyticsEventName> =
  () => Promise<PosthogCapture<E> | null>;

async function postCapture<E extends ServerAnalyticsEventName>(
  key: string,
  event: E,
  capture: PosthogCapture<E>,
): Promise<void> {
  const response = await fetch(CAPTURE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: key,
      event,
      distinct_id: capture.distinctId,
      uuid: capture.uuid,
      timestamp: capture.timestamp.toISOString(),
      properties: { ...capture.properties, $geoip_disable: true },
    }),
    signal: AbortSignal.timeout(CAPTURE_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`PostHog capture answered HTTP ${String(response.status)}`);
  }
}

async function resolveAndPost<E extends ServerAnalyticsEventName>(
  key: string,
  event: E,
  resolve: ResolvePosthogCapture<E>,
): Promise<void> {
  const capture = await resolve();

  if (capture === null) {
    return;
  }

  await postCapture(key, event, capture);
}

export function capturePosthogEvent<E extends ServerAnalyticsEventName>(
  event: E,
  resolve: ResolvePosthogCapture<E>,
): void {
  const key = env.POSTHOG_KEY;

  if (key === undefined) {
    return;
  }

  runInBackground(resolveAndPost(key, event, resolve), { phase: CAPTURE_PHASE, event });
}
