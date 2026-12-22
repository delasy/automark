import { time } from "@automark/shared/constants";
import { delay } from "@automark/shared/utils";
import { createStore } from "zustand/vanilla";
import { clientEnv } from "../env/client";
import { withJitter } from "./backoff";

export type ConnectionStatus = "online" | "offline";

export interface ConnectionMonitorState {
  probing: boolean;
  status: ConnectionStatus;
}

const SUSPICION_GRACE_MS = time.ONE_SECOND * 3;
const PROBE_TIMEOUT_MS = time.FIVE_SECONDS;
const RETRY_INITIAL_DELAY_MS = time.ONE_SECOND;
const RETRY_MAX_DELAY_MS = time.THIRTY_SECONDS;
const RETRY_JITTER_RATIO = 0.25;
const WAKE_WATCH_INTERVAL_MS = time.ONE_SECOND;
const WAKE_GAP_FACTOR = 2;
const MIN_PROBE_GAP_MS = time.ONE_SECOND;

const INITIAL_STATE: ConnectionMonitorState = { probing: false, status: "online" };

export const connectionMonitorStore = createStore<ConnectionMonitorState>()(() => INITIAL_STATE);

let starts = 0;
let running = false;
let teardownQueued = false;
let generation = 0;
let detachWindowListeners: (() => void) | null = null;

let suspectedAt: number | null = null;
let offlineHinted = false;
let decisionDeferred = false;
let probeInFlight = false;
let lastProbeAt = Number.NEGATIVE_INFINITY;
let retryDelayMs: number = RETRY_INITIAL_DELAY_MS;
let timer: ReturnType<typeof setTimeout> | null = null;
let wakeWatch: ReturnType<typeof setInterval> | null = null;
let wakeWatchTickAt = 0;

function isVisible(): boolean {
  return document.visibilityState === "visible";
}

function clearTimer(): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
}

function schedule(delayMs: number, onFire: () => void): void {
  clearTimer();

  timer = setTimeout(() => {
    timer = null;
    onFire();
  }, delayMs);
}

function stopWakeWatch(): void {
  if (wakeWatch !== null) {
    clearInterval(wakeWatch);
    wakeWatch = null;
  }
}

function startWakeWatch(): void {
  stopWakeWatch();
  wakeWatchTickAt = Date.now();

  wakeWatch = setInterval(() => {
    const now = Date.now();
    const woke = now - wakeWatchTickAt > WAKE_WATCH_INTERVAL_MS * WAKE_GAP_FACTOR;
    wakeWatchTickAt = now;

    if (woke && isVisible()) {
      retryDelayMs = RETRY_INITIAL_DELAY_MS;
      void probe();
    }
  }, WAKE_WATCH_INTERVAL_MS);
}

async function isApiReachable(): Promise<boolean> {
  try {
    await fetch(`${clientEnv.NEXT_PUBLIC_API_URL}/api/ping`, {
      cache: "no-store",
      credentials: "omit",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    return true;
  } catch {
    return false;
  }
}

function clearSuspicion(): void {
  suspectedAt = null;
  offlineHinted = false;
  decisionDeferred = false;
  clearTimer();
  stopWakeWatch();
}

function goOnline(): void {
  clearSuspicion();
  retryDelayMs = RETRY_INITIAL_DELAY_MS;
  connectionMonitorStore.setState({ probing: false, status: "online" });
}

function scheduleRetry(): void {
  schedule(withJitter(retryDelayMs, RETRY_JITTER_RATIO), () => {
    void probe();
  });
}

function goOffline(): void {
  clearSuspicion();
  retryDelayMs = RETRY_INITIAL_DELAY_MS;
  connectionMonitorStore.setState({ probing: false, status: "offline" });
  startWakeWatch();
  scheduleRetry();
}

function decideOffline(): void {
  if (!isVisible()) {
    decisionDeferred = true;
    return;
  }

  goOffline();
}

function handleProbeResult(reachable: boolean): void {
  if (connectionMonitorStore.getState().status === "offline") {
    if (reachable) {
      goOnline();
      return;
    }

    connectionMonitorStore.setState({ probing: false });
    retryDelayMs = Math.min(retryDelayMs * 2, RETRY_MAX_DELAY_MS);
    scheduleRetry();
    return;
  }

  if (reachable) {
    clearSuspicion();
    return;
  }

  if (suspectedAt !== null && Date.now() - suspectedAt >= SUSPICION_GRACE_MS) {
    decideOffline();
  }
}

async function probe(): Promise<void> {
  if (probeInFlight) {
    return;
  }

  probeInFlight = true;
  const probeGeneration = generation;

  if (connectionMonitorStore.getState().status === "offline") {
    clearTimer();
    connectionMonitorStore.setState({ probing: true });
  }

  const wait = lastProbeAt + MIN_PROBE_GAP_MS - Date.now();

  if (wait > 0) {
    await delay(wait);
  }

  lastProbeAt = Date.now();
  const reachable = probeGeneration === generation ? await isApiReachable() : false;

  if (probeGeneration !== generation) {
    return;
  }

  probeInFlight = false;
  handleProbeResult(reachable);
}

function handleGraceElapsed(): void {
  if (offlineHinted && !navigator.onLine) {
    decideOffline();
    return;
  }

  void probe();
}

function suspect(hintedOffline: boolean): void {
  if (!running || connectionMonitorStore.getState().status === "offline") {
    return;
  }

  if (hintedOffline) {
    offlineHinted = true;
  }

  if (suspectedAt !== null) {
    return;
  }

  suspectedAt = Date.now();
  schedule(SUSPICION_GRACE_MS, handleGraceElapsed);

  if (!hintedOffline) {
    void probe();
  }
}

export function reportConnectionSuspect(): void {
  suspect(false);
}

export function isConnectionMonitorRunning(): boolean {
  return running;
}

function recheck(): void {
  if (connectionMonitorStore.getState().status === "offline") {
    retryDelayMs = RETRY_INITIAL_DELAY_MS;
    void probe();
    return;
  }

  if (suspectedAt !== null && (decisionDeferred || !offlineHinted)) {
    decisionDeferred = false;
    void probe();
  }
}

function handleOffline(): void {
  if (!navigator.onLine) {
    suspect(true);
  }
}

function handleOnline(): void {
  offlineHinted = false;
  recheck();
}

function handleVisibilityChange(): void {
  if (isVisible()) {
    recheck();
  }
}

function attachWindowListeners(): () => void {
  window.addEventListener("offline", handleOffline);
  window.addEventListener("online", handleOnline);
  window.addEventListener("pageshow", recheck);
  window.addEventListener("focus", recheck);
  document.addEventListener("visibilitychange", handleVisibilityChange);

  return () => {
    window.removeEventListener("offline", handleOffline);
    window.removeEventListener("online", handleOnline);
    window.removeEventListener("pageshow", recheck);
    window.removeEventListener("focus", recheck);
    document.removeEventListener("visibilitychange", handleVisibilityChange);
  };
}

function teardown(): void {
  running = false;
  generation += 1;
  probeInFlight = false;
  clearSuspicion();
  retryDelayMs = RETRY_INITIAL_DELAY_MS;
  detachWindowListeners?.();
  detachWindowListeners = null;
  connectionMonitorStore.setState(INITIAL_STATE);
}

export function startConnectionMonitor(): () => void {
  starts += 1;
  teardownQueued = false;

  if (!running) {
    running = true;
    detachWindowListeners = attachWindowListeners();

    if (!navigator.onLine) {
      suspect(true);
    }
  }

  let stopped = false;

  return () => {
    if (stopped) {
      return;
    }

    stopped = true;
    starts -= 1;

    if (starts > 0) {
      return;
    }

    teardownQueued = true;
    queueMicrotask(() => {
      if (teardownQueued && starts === 0) {
        teardownQueued = false;
        teardown();
      }
    });
  };
}
