import { analyticsEvents } from "@automark/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnalyticsLanding, AnalyticsRuntime } from "../../src/lib/analytics";

interface StartOptions {
  key: string;
  landing: AnalyticsLanding | null;
  onIdentifiedChange: (identified: boolean) => void;
}

interface PosthogEnv {
  NEXT_PUBLIC_POSTHOG_KEY: string | undefined;
}

const mocks = vi.hoisted(() => {
  const env: PosthogEnv = { NEXT_PUBLIC_POSTHOG_KEY: "phc_test" };
  return { env, start: vi.fn<(options: StartOptions) => AnalyticsRuntime>() };
});

vi.mock("../../src/env/client", () => ({ clientEnv: mocks.env }));
vi.mock("../../src/lib/posthog-runtime", () => ({ startPosthogRuntime: mocks.start }));

const USER = { email: "ada@example.com", id: "user-1", name: "Ada" };
const CTA = { cta: "start_trial", location: "landing_hero" } as const;

function fakeRuntime(): AnalyticsRuntime {
  return {
    capture: vi.fn(),
    identify: vi.fn(),
    reset: vi.fn(),
    sessionId: vi.fn(() => "session-1"),
    syncRoute: vi.fn(),
    syncSessionUser: vi.fn(),
  };
}

function stubPage(pathname: string): void {
  vi.stubGlobal("window", { location: { href: `https://automark.example${pathname}`, pathname } });
  vi.stubGlobal("document", { referrer: "https://search.example/" });
}

async function loadModule(): Promise<typeof import("../../src/lib/analytics")> {
  vi.resetModules();
  return import("../../src/lib/analytics");
}

async function loaded(
  analytics: typeof import("../../src/lib/analytics"),
  runtime: AnalyticsRuntime,
): Promise<void> {
  mocks.start.mockReturnValueOnce(runtime);
  analytics.loadAnalytics();
  await vi.dynamicImportSettled();
}

beforeEach(() => {
  mocks.env.NEXT_PUBLIC_POSTHOG_KEY = "phc_test";
  mocks.start.mockReset();
  stubPage("/");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("analytics without a PostHog key", () => {
  it("never loads PostHog and drops every call", async () => {
    mocks.env.NEXT_PUBLIC_POSTHOG_KEY = undefined;
    const analytics = await loadModule();

    analytics.identifyAnalyticsUser(USER);
    analytics.loadAnalytics();
    await vi.dynamicImportSettled();

    expect(mocks.start).not.toHaveBeenCalled();
  });
});

describe("analytics loading", () => {
  it("replays calls made before PostHog loaded, in order, with the page URL of the moment", async () => {
    const analytics = await loadModule();
    const runtime = fakeRuntime();

    analytics.captureAnalyticsEvent(analyticsEvents.ctaClicked, CTA);
    analytics.identifyAnalyticsUser(USER);
    analytics.syncAnalyticsSessionUser("user-1");
    analytics.resetAnalyticsUser();
    await loaded(analytics, runtime);

    expect(runtime.capture).toHaveBeenCalledWith(analyticsEvents.ctaClicked, CTA, {
      currentUrl: "https://automark.example/",
      timestamp: expect.any(Date),
    });
    expect(runtime.identify).toHaveBeenCalledWith(USER);
    expect(runtime.syncSessionUser).toHaveBeenCalledWith("user-1");
    expect(runtime.reset).toHaveBeenCalledOnce();
  });

  it("sends calls straight to a loaded PostHog, letting it read the URL itself", async () => {
    const analytics = await loadModule();
    const runtime = fakeRuntime();
    await loaded(analytics, runtime);

    analytics.captureAnalyticsEvent(analyticsEvents.ctaClicked, CTA);
    analytics.syncAnalyticsRoute();

    expect(runtime.capture).toHaveBeenCalledWith(analyticsEvents.ctaClicked, CTA, {
      currentUrl: null,
      timestamp: expect.any(Date),
    });
    expect(runtime.syncRoute).toHaveBeenCalledOnce();
  });

  it("keeps at most 50 calls while PostHog loads", async () => {
    const analytics = await loadModule();
    const runtime = fakeRuntime();

    for (let index = 0; index < 60; index += 1) {
      analytics.resetAnalyticsUser();
    }
    await loaded(analytics, runtime);

    expect(runtime.reset).toHaveBeenCalledTimes(50);
  });

  it("captures nothing off the signup funnel", async () => {
    stubPage("/automark/settings");
    const analytics = await loadModule();
    const runtime = fakeRuntime();
    await loaded(analytics, runtime);

    analytics.captureAnalyticsEvent(analyticsEvents.ctaClicked, CTA);

    expect(runtime.capture).not.toHaveBeenCalled();
  });

  it("loads PostHog once, handing it the first landing snapshot", async () => {
    const analytics = await loadModule();
    analytics.snapshotAnalyticsLanding();
    stubPage("/pricing");
    analytics.snapshotAnalyticsLanding();
    await loaded(analytics, fakeRuntime());
    analytics.loadAnalytics();
    await vi.dynamicImportSettled();

    expect(mocks.start).toHaveBeenCalledOnce();
    expect(mocks.start.mock.calls[0]?.[0]).toMatchObject({
      key: "phc_test",
      landing: { referrer: "https://search.example/", url: "https://automark.example/" },
    });
  });

  it("does not sync the route before PostHog loads", async () => {
    const analytics = await loadModule();
    const runtime = fakeRuntime();

    analytics.syncAnalyticsRoute();
    await loaded(analytics, runtime);

    expect(runtime.syncRoute).not.toHaveBeenCalled();
  });

  it("keeps the page working when PostHog throws", async () => {
    const analytics = await loadModule();
    const runtime = fakeRuntime();
    vi.mocked(runtime.identify).mockImplementation(() => {
      throw new Error("posthog broke");
    });
    await loaded(analytics, runtime);

    expect(() => analytics.identifyAnalyticsUser(USER)).not.toThrow();
  });

  it("drops queued and later calls when PostHog fails to start", async () => {
    const analytics = await loadModule();
    const runtime = fakeRuntime();
    mocks.start.mockImplementationOnce(() => {
      throw new Error("blocked");
    });

    analytics.resetAnalyticsUser();
    analytics.loadAnalytics();
    await vi.dynamicImportSettled();
    analytics.resetAnalyticsUser();
    mocks.start.mockReturnValueOnce(runtime);
    analytics.loadAnalytics();
    await vi.dynamicImportSettled();

    expect(mocks.start).toHaveBeenCalledOnce();
    expect(runtime.reset).not.toHaveBeenCalled();
  });
});

describe("analytics session sync", () => {
  async function identifiedModule(): Promise<{
    analytics: typeof import("../../src/lib/analytics");
    setIdentified: (identified: boolean) => void;
  }> {
    const analytics = await loadModule();
    await loaded(analytics, fakeRuntime());
    const options = mocks.start.mock.calls[0]?.[0];

    if (options === undefined) {
      throw new Error("PostHog never started");
    }

    return { analytics, setIdentified: options.onIdentifiedChange };
  }

  it("needs a sync once PostHog holds an identified user and no guard claims it", async () => {
    const { analytics, setIdentified } = await identifiedModule();
    const listener = vi.fn();
    analytics.subscribeAnalyticsSessionSync(listener);

    expect(analytics.needsAnalyticsSessionSync()).toBe(false);
    setIdentified(true);
    setIdentified(true);

    expect(analytics.needsAnalyticsSessionSync()).toBe(true);
    expect(listener).toHaveBeenCalledOnce();
  });

  it("hands the sync to a guard while it holds its claim", async () => {
    const { analytics, setIdentified } = await identifiedModule();
    setIdentified(true);
    const listener = vi.fn();
    analytics.subscribeAnalyticsSessionSync(listener);

    const release = analytics.claimAnalyticsSessionSync();
    expect(analytics.needsAnalyticsSessionSync()).toBe(false);
    release();

    expect(analytics.needsAnalyticsSessionSync()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("stops notifying a listener after it unsubscribes", async () => {
    const { analytics, setIdentified } = await identifiedModule();
    const listener = vi.fn();
    const unsubscribe = analytics.subscribeAnalyticsSessionSync(listener);

    unsubscribe();
    setIdentified(true);

    expect(listener).not.toHaveBeenCalled();
  });
});

describe("analyticsSessionId", () => {
  it("is the loaded PostHog's session, and none before it loads", async () => {
    const analytics = await loadModule();

    expect(analytics.analyticsSessionId()).toBeUndefined();

    await loaded(analytics, fakeRuntime());

    expect(analytics.analyticsSessionId()).toBe("session-1");
  });
});
