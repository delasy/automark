// @vitest-environment happy-dom
import { httpStatus, time } from "@automark/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type ConnectionMonitorModule = typeof import("../../src/lib/connection-monitor");

const API_URL = "https://api.automark.test";
const GRACE_MS = 3 * time.ONE_SECOND;
const SLEEP_MS = time.TEN_MINUTES;

vi.mock("../../src/env/client", () => ({
  clientEnv: { NEXT_PUBLIC_API_URL: "https://api.automark.test" },
}));

interface ProbeCall {
  at: number;
  init: RequestInit | undefined;
  url: string;
}

let monitor: ConnectionMonitorModule;
let stopMonitor: (() => void) | null = null;
let browserOnline = true;
let tabHidden = false;
let apiReachable = true;
let apiStatus: number = httpStatus.OK;
let probes: ProbeCall[] = [];

function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  probes.push({ at: Date.now(), init, url: String(input) });

  if (!apiReachable) {
    return Promise.reject(new TypeError("Failed to fetch"));
  }

  return Promise.resolve(new Response(null, { status: apiStatus }));
}

function status(): string {
  return monitor.connectionMonitorStore.getState().status;
}

async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
}

function start(): void {
  stopMonitor = monitor.startConnectionMonitor();
}

async function goOfflineThroughProbe(): Promise<void> {
  apiReachable = false;
  monitor.reportConnectionSuspect();
  await advance(GRACE_MS);
  expect(status()).toBe("offline");
}

function retryGaps(): number[] {
  return probes.slice(1).map((probe, index) => probe.at - (probes[index]?.at ?? 0));
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0);
  browserOnline = true;
  tabHidden = false;
  apiReachable = true;
  apiStatus = httpStatus.OK;
  probes = [];
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => browserOnline });
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => (tabHidden ? "hidden" : "visible"),
  });
  vi.stubGlobal("fetch", fakeFetch);
  vi.resetModules();
  monitor = await import("../../src/lib/connection-monitor");
});

afterEach(async () => {
  stopMonitor?.();
  stopMonitor = null;
  await Promise.resolve();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("connection monitor", () => {
  it("ignores suspicions before a signed-in layout starts it", async () => {
    apiReachable = false;

    monitor.reportConnectionSuspect();
    window.dispatchEvent(new Event("offline"));
    await advance(GRACE_MS * 3);

    expect(status()).toBe("online");
    expect(probes).toHaveLength(0);
  });

  it("goes offline once a suspicion has lasted the grace period and the probe still fails", async () => {
    start();
    apiReachable = false;

    monitor.reportConnectionSuspect();
    await advance(GRACE_MS - 1);
    expect(status()).toBe("online");

    await advance(1);
    expect(status()).toBe("offline");
  });

  it("probes the api's ping route without cache or credentials", async () => {
    start();
    apiReachable = false;

    monitor.reportConnectionSuspect();
    await advance(GRACE_MS);

    expect(probes.length).toBeGreaterThan(0);

    for (const probe of probes) {
      expect(probe.url).toBe(`${API_URL}/api/ping`);
      expect(probe.init?.cache).toBe("no-store");
      expect(probe.init?.credentials).toBe("omit");
    }
  });

  it("shows nothing for a blip that clears before the grace period ends", async () => {
    start();
    apiReachable = false;

    monitor.reportConnectionSuspect();
    await advance(GRACE_MS - time.ONE_SECOND);
    apiReachable = true;
    await advance(GRACE_MS * 3);

    expect(status()).toBe("online");
  });

  it("counts any HTTP response from the probe, a 5xx included, as reachable", async () => {
    start();
    apiStatus = httpStatus.SERVICE_UNAVAILABLE;

    monitor.reportConnectionSuspect();
    await advance(GRACE_MS * 3);

    expect(status()).toBe("online");
  });

  it("goes offline on the browser's offline event after the grace period without probing", async () => {
    start();
    browserOnline = false;
    window.dispatchEvent(new Event("offline"));

    await advance(GRACE_MS - 1);
    expect(status()).toBe("online");

    await advance(1);
    expect(status()).toBe("offline");
    expect(probes).toHaveLength(0);
  });

  it("shows nothing when the browser comes back online within the grace period", async () => {
    start();
    browserOnline = false;
    window.dispatchEvent(new Event("offline"));
    await advance(15 * time.ONE_TENTH_SECOND);

    browserOnline = true;
    window.dispatchEvent(new Event("online"));
    await advance(GRACE_MS * 3);

    expect(status()).toBe("online");
  });

  it("stays offline on the online event alone while the api is still unreachable", async () => {
    start();
    await goOfflineThroughProbe();
    await advance(time.ONE_SECOND + 15 * time.ONE_TENTH_SECOND);
    const before = probes.length;

    browserOnline = true;
    window.dispatchEvent(new Event("online"));
    await advance(0);

    expect(probes.length, "the online event should re-probe at once").toBe(before + 1);
    expect(status()).toBe("offline");
  });

  it("comes back online on the first successful retry probe", async () => {
    start();
    await goOfflineThroughProbe();

    apiReachable = true;
    await advance(time.ONE_SECOND);

    expect(status()).toBe("online");
  });

  it("retries while offline at 1s, 2s, 4s… capped at 30s", async () => {
    start();
    await goOfflineThroughProbe();
    probes = [];

    await advance(
      time.ONE_SECOND +
        2 * time.ONE_SECOND +
        4 * time.ONE_SECOND +
        8 * time.ONE_SECOND +
        16 * time.ONE_SECOND +
        time.THIRTY_SECONDS +
        time.THIRTY_SECONDS,
    );

    expect(retryGaps()).toEqual([
      2 * time.ONE_SECOND,
      4 * time.ONE_SECOND,
      8 * time.ONE_SECOND,
      16 * time.ONE_SECOND,
      time.THIRTY_SECONDS,
      time.THIRTY_SECONDS,
    ]);
  });

  it("probes within a second of waking from sleep, though a 30s retry is pending, and restarts the backoff", async () => {
    start();
    await goOfflineThroughProbe();
    await advance(
      time.ONE_SECOND +
        2 * time.ONE_SECOND +
        4 * time.ONE_SECOND +
        8 * time.ONE_SECOND +
        16 * time.ONE_SECOND,
    );
    probes = [];

    vi.setSystemTime(Date.now() + SLEEP_MS);
    await advance(time.ONE_SECOND);
    expect(probes, "a wake should re-probe at once").toHaveLength(1);

    await advance(2 * time.ONE_SECOND);
    expect(retryGaps()).toEqual([2 * time.ONE_SECOND]);
  });

  it("takes a hidden tab's late timer ticks for throttling, not a wake", async () => {
    start();
    await goOfflineThroughProbe();
    await advance(
      time.ONE_SECOND +
        2 * time.ONE_SECOND +
        4 * time.ONE_SECOND +
        8 * time.ONE_SECOND +
        16 * time.ONE_SECOND,
    );
    probes = [];

    tabHidden = true;
    vi.setSystemTime(Date.now() + SLEEP_MS);
    await advance(time.ONE_SECOND);

    expect(probes).toHaveLength(0);
  });

  it("re-probes at once when the tab becomes visible while offline", async () => {
    start();
    await goOfflineThroughProbe();
    await advance(time.ONE_SECOND + 2 * time.ONE_SECOND + 15 * time.ONE_TENTH_SECOND);
    const before = probes.length;

    apiReachable = true;
    document.dispatchEvent(new Event("visibilitychange"));
    await advance(0);

    expect(probes.length).toBe(before + 1);
    expect(status()).toBe("online");
  });

  it("decides nothing while the tab is hidden and checks again when it is shown", async () => {
    start();
    tabHidden = true;
    apiReachable = false;

    monitor.reportConnectionSuspect();
    await advance(GRACE_MS * 3);
    expect(status()).toBe("online");

    tabHidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    await advance(time.ONE_SECOND);

    expect(status()).toBe("offline");
  });

  it("probes at most once a second however many signals fire", async () => {
    start();
    apiReachable = false;

    for (let i = 0; i < 20; i += 1) {
      monitor.reportConnectionSuspect();
      window.dispatchEvent(new Event("focus"));
      window.dispatchEvent(new Event("pageshow"));
      await advance(time.ONE_TENTH_SECOND);
    }

    await advance(GRACE_MS);

    const gaps = retryGaps();
    expect(probes.length).toBeGreaterThan(1);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(time.ONE_SECOND);
  });

  it("keeps the offline state when a layout remount stops and restarts it in the same tick", async () => {
    start();
    await goOfflineThroughProbe();

    stopMonitor?.();
    stopMonitor = monitor.startConnectionMonitor();
    await Promise.resolve();

    expect(status()).toBe("offline");
  });

  it("goes offline after the grace period when it starts with the browser already offline", async () => {
    browserOnline = false;
    start();

    await advance(GRACE_MS);

    expect(status()).toBe("offline");
  });

  it("keeps running while another signed-in layout still holds it, even if one stops twice", async () => {
    start();
    const stopOther = monitor.startConnectionMonitor();
    await goOfflineThroughProbe();

    stopOther();
    stopOther();
    await Promise.resolve();

    expect(status()).toBe("offline");
  });

  it("runs only between the first signed-in layout's start and the last one's stop", async () => {
    const before = monitor.isConnectionMonitorRunning();
    start();
    const afterStart = monitor.isConnectionMonitorRunning();

    stopMonitor?.();
    stopMonitor = null;
    await Promise.resolve();

    expect({ before, afterStart, afterStop: monitor.isConnectionMonitorRunning() }).toEqual({
      before: false,
      afterStart: true,
      afterStop: false,
    });
  });

  it("resets to online once the last signed-in layout unmounts", async () => {
    start();
    await goOfflineThroughProbe();

    stopMonitor?.();
    stopMonitor = null;
    await Promise.resolve();

    expect(status()).toBe("online");
  });

  it("ignores focus, tab show and hide, and browser offline signals while nothing is suspected", async () => {
    start();
    apiReachable = false;

    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("offline"));
    tabHidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    tabHidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    await advance(GRACE_MS * 2);

    expect(probes).toHaveLength(0);
    expect(status()).toBe("online");
  });

  it("sends no probe that was waiting out the one-second gap when the last layout stops", async () => {
    start();
    apiReachable = false;

    monitor.reportConnectionSuspect();
    await advance(time.ONE_TENTH_SECOND);
    window.dispatchEvent(new Event("focus"));
    stopMonitor?.();
    stopMonitor = null;
    await advance(GRACE_MS * 2);

    expect(probes).toHaveLength(1);
    expect(status()).toBe("online");
  });
});
