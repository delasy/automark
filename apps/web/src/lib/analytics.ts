import type { AnalyticsEventName, AnalyticsEventProperties } from "@automark/shared/constants";
import { isAnalyticsFunnelPath } from "@automark/shared/utils";
import { clientEnv } from "../env/client";

export interface AnalyticsUser {
  email: string;
  id: string;
  name: string;
}

export interface AnalyticsLanding {
  referrer: string;
  url: string;
}

export interface AnalyticsCaptureOptions {
  currentUrl: string | null;
  timestamp: Date;
}

export interface AnalyticsRuntime {
  capture: <E extends AnalyticsEventName>(
    event: E,
    properties: AnalyticsEventProperties[E],
    options: AnalyticsCaptureOptions,
  ) => void;
  identify: (user: AnalyticsUser) => void;
  reset: () => void;
  sessionId: () => string | undefined;
  syncRoute: () => void;
  syncSessionUser: (userId: string | null) => void;
}

type AnalyticsCall = (runtime: AnalyticsRuntime) => void;

type LoadState = "failed" | "idle" | "loaded" | "loading";

type Listener = () => void;

const MAX_QUEUED_CALLS = 50;

let runtime: AnalyticsRuntime | null = null;
let loadState: LoadState = "idle";
let queuedCalls: AnalyticsCall[] = [];
let landing: AnalyticsLanding | null = null;

let posthogIdentified = false;
let sessionGuardCount = 0;
const sessionSyncListeners = new Set<Listener>();

function notifySessionSyncListeners(): void {
  for (const listener of sessionSyncListeners) {
    listener();
  }
}

function setPosthogIdentified(identified: boolean): void {
  if (identified !== posthogIdentified) {
    posthogIdentified = identified;
    notifySessionSyncListeners();
  }
}

function runSafely(target: AnalyticsRuntime, call: AnalyticsCall): void {
  try {
    call(target);
  } catch {
    // Analytics must never break the page it measures.
  }
}

function dispatch(call: AnalyticsCall): void {
  if (clientEnv.NEXT_PUBLIC_POSTHOG_KEY === undefined || loadState === "failed") {
    return;
  }

  if (runtime !== null) {
    runSafely(runtime, call);
    return;
  }

  if (queuedCalls.length < MAX_QUEUED_CALLS) {
    queuedCalls.push(call);
  }
}

export function captureAnalyticsEvent<E extends AnalyticsEventName>(
  event: E,
  properties: AnalyticsEventProperties[E],
): void {
  if (!isAnalyticsFunnelPath(window.location.pathname)) {
    return;
  }

  const options: AnalyticsCaptureOptions = {
    currentUrl: runtime === null ? window.location.href : null,
    timestamp: new Date(),
  };

  dispatch((target) => target.capture(event, properties, options));
}

export function identifyAnalyticsUser(user: AnalyticsUser): void {
  dispatch((target) => target.identify(user));
}

export function resetAnalyticsUser(): void {
  dispatch((target) => target.reset());
}

export function syncAnalyticsSessionUser(userId: string | null): void {
  dispatch((target) => target.syncSessionUser(userId));
}

export function subscribeAnalyticsSessionSync(listener: Listener): () => void {
  sessionSyncListeners.add(listener);

  return () => {
    sessionSyncListeners.delete(listener);
  };
}

export function needsAnalyticsSessionSync(): boolean {
  return posthogIdentified && sessionGuardCount === 0;
}

export function claimAnalyticsSessionSync(): () => void {
  sessionGuardCount += 1;
  notifySessionSyncListeners();

  return () => {
    sessionGuardCount -= 1;
    notifySessionSyncListeners();
  };
}

export function analyticsSessionId(): string | undefined {
  return runtime?.sessionId();
}

export function syncAnalyticsRoute(): void {
  if (runtime !== null) {
    runSafely(runtime, (target) => target.syncRoute());
  }
}

export function snapshotAnalyticsLanding(): void {
  landing ??= { referrer: document.referrer, url: window.location.href };
}

export function loadAnalytics(): void {
  const key = clientEnv.NEXT_PUBLIC_POSTHOG_KEY;

  if (key === undefined || loadState !== "idle") {
    return;
  }

  loadState = "loading";

  import("./posthog-runtime")
    .then(({ startPosthogRuntime }) => {
      const started = startPosthogRuntime({
        key,
        landing,
        onIdentifiedChange: setPosthogIdentified,
      });
      const calls = queuedCalls;

      runtime = started;
      loadState = "loaded";
      queuedCalls = [];

      for (const call of calls) {
        runSafely(started, call);
      }
    })
    .catch(() => {
      loadState = "failed";
      queuedCalls = [];
    });
}
