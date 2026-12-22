import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnalyticsLanding } from "../../src/lib/analytics";
import type { ConsentChoices, ConsentUpdateListener } from "../../src/lib/consent";
import { storageKeys } from "../../src/lib/storage-keys";

type BeforeSend = (result: { event: string } | null) => { event: string } | null;

interface PosthogInitConfig {
  before_send: BeforeSend[];
  loaded: () => void;
}

interface CaptureCall {
  event: string;
  options: unknown;
  properties: Record<string, unknown>;
}

const fake = vi.hoisted(() => ({
  captures: [] as CaptureCall[],
  config: null as PosthogInitConfig | null,
  consentGranted: false,
  consentListeners: [] as ConsentUpdateListener[],
  distinctId: "anon-1",
  identifyCalls: [] as Array<{ id: string; properties: Record<string, string> }>,
  optedIn: false,
  recording: false,
  resets: 0,
  sessionId: "session-1",
  sessionProperties: {} as Record<string, string>,
  userState: "anonymous",
}));

vi.mock("posthog-js", () => ({
  default: {
    capture: (event: string, properties: Record<string, unknown>, options: unknown) => {
      fake.captures.push({ event, options, properties });
    },
    clear_opt_in_out_capturing: () => {
      fake.optedIn = false;
    },
    get_distinct_id: () => fake.distinctId,
    get_property: (name: string) => (name === "$user_state" ? fake.userState : undefined),
    get_session_id: () => fake.sessionId,
    getSessionProperty: (name: string) => fake.sessionProperties[name],
    identify: (id: string, properties: Record<string, string>) => {
      fake.identifyCalls.push({ id, properties });
      fake.distinctId = id;
      fake.userState = "identified";
    },
    init: (_key: string, config: PosthogInitConfig) => {
      fake.config = config;
    },
    opt_in_capturing: () => {
      fake.optedIn = true;
    },
    opt_out_capturing: () => {
      fake.optedIn = false;
    },
    register_for_session: (properties: Record<string, string>) => {
      Object.assign(fake.sessionProperties, properties);
    },
    reset: () => {
      fake.resets += 1;
      fake.distinctId = `anon-${String(fake.resets + 1)}`;
      fake.userState = "anonymous";
    },
    startSessionRecording: () => {
      fake.recording = true;
    },
    stopSessionRecording: () => {
      fake.recording = false;
    },
  },
}));

vi.mock("../../src/lib/consent", () => ({
  isAnalyticsConsentGranted: () => fake.consentGranted,
  subscribeConsentUpdates: (listener: ConsentUpdateListener) => {
    fake.consentListeners.push(listener);
    return () => undefined;
  },
}));

const { startPosthogRuntime } = await import("../../src/lib/posthog-runtime");

const KEY = "phc_test";
const USER = { email: "ada@example.com", id: "user-1", name: "Ada" };
const OTHER_USER = { email: "bob@example.com", id: "user-2", name: "Bob" };

class MemoryStorage {
  public getItem(name: string): string | null {
    const value: unknown = Reflect.get(this, name);
    return typeof value === "string" ? value : null;
  }

  public removeItem(name: string): void {
    Reflect.deleteProperty(this, name);
  }

  public setItem(name: string, value: string): void {
    Reflect.set(this, name, value);
  }
}

interface Storages {
  local: MemoryStorage;
  session: MemoryStorage;
}

function stubBrowser(pathname: string, storages: Storages | "blocked"): void {
  const blocked = (): never => {
    throw new Error("SecurityError");
  };

  vi.stubGlobal("document", { cookie: "" });
  vi.stubGlobal(
    "window",
    storages === "blocked"
      ? {
          get localStorage(): never {
            return blocked();
          },
          location: { pathname },
          get sessionStorage(): never {
            return blocked();
          },
        }
      : { localStorage: storages.local, location: { pathname }, sessionStorage: storages.session },
  );
}

function setPath(pathname: string): void {
  vi.stubGlobal("window", { ...window, location: { pathname } });
}

function emitConsent(analytics: boolean): void {
  const choices: ConsentChoices = { analytics, marketing: false, preference: false };

  for (const listener of fake.consentListeners) {
    listener(choices);
  }
}

function loadedConfig(): PosthogInitConfig {
  if (fake.config === null) {
    throw new Error("posthog.init was not called");
  }

  return fake.config;
}

function start(landing: AnalyticsLanding | null = null) {
  const identified: boolean[] = [];
  const runtime = startPosthogRuntime({
    key: KEY,
    landing,
    onIdentifiedChange: (value) => identified.push(value),
  });

  loadedConfig().loaded();

  return { identified, runtime };
}

let storages: Storages;

beforeEach(() => {
  Object.assign(fake, {
    captures: [],
    config: null,
    consentGranted: false,
    consentListeners: [],
    distinctId: "anon-1",
    identifyCalls: [],
    optedIn: false,
    recording: false,
    resets: 0,
    sessionId: "session-1",
    sessionProperties: {},
    userState: "anonymous",
  });
  storages = { local: new MemoryStorage(), session: new MemoryStorage() };
  stubBrowser("/pricing", storages);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("startPosthogRuntime consent", () => {
  it("persists granted consent and records replay on a funnel page", () => {
    fake.consentGranted = true;

    const { identified } = start();

    expect(storages.local.getItem(storageKeys.posthogConsent)).toBe("1");
    expect(fake.recording).toBe(true);
    expect(identified).toEqual([false]);
  });

  it("clears stored consent and never records without consent", () => {
    storages.local.setItem(storageKeys.posthogConsent, "1");

    start();

    expect(storages.local.getItem(storageKeys.posthogConsent)).toBeNull();
    expect(fake.recording).toBe(false);
  });

  it("starts with blocked storage without throwing", () => {
    stubBrowser("/pricing", "blocked");
    fake.consentGranted = true;

    expect(() => start()).not.toThrow();

    emitConsent(false);

    expect(fake.optedIn).toBe(false);
  });

  it("opts in and identifies the held user when consent is granted later", () => {
    const { identified, runtime } = start({
      referrer: "",
      url: "https://automark.example/?utm_source=x&utm_medium=&gclid=g1",
    });

    runtime.identify(USER);

    expect(fake.identifyCalls).toEqual([]);

    emitConsent(true);

    expect(fake.optedIn).toBe(true);
    expect(fake.sessionProperties).toEqual({
      gclid: "g1",
      landing_url: "https://automark.example/?utm_source=x&utm_medium=&gclid=g1",
      utm_source: "x",
    });
    expect(fake.identifyCalls).toEqual([
      { id: USER.id, properties: { email: USER.email, name: USER.name } },
    ]);
    expect(fake.recording).toBe(true);
    expect(identified.at(-1)).toBe(true);
  });

  it("keeps the first landing of the session", () => {
    fake.sessionProperties = { landing_url: "https://automark.example/first" };
    fake.consentGranted = true;

    start({ referrer: "", url: "https://automark.example/second?utm_source=y" });

    expect(fake.sessionProperties).toEqual({ landing_url: "https://automark.example/first" });
  });

  it("ignores a consent update that changes nothing", () => {
    fake.consentGranted = true;
    const { identified } = start();

    emitConsent(true);

    expect(identified).toEqual([false]);
  });

  it("opts out and removes only PostHog storage when consent is withdrawn", () => {
    fake.consentGranted = true;
    storages.local.setItem(`ph_${KEY}_posthog`, "state");
    storages.local.setItem("unrelated", "keep");
    storages.session.setItem(`ph_${KEY}_window_id`, "w");
    const { identified, runtime } = start();
    runtime.identify(USER);

    emitConsent(false);

    expect(fake.optedIn).toBe(false);
    expect(fake.recording).toBe(false);
    expect(storages.local.getItem(`ph_${KEY}_posthog`)).toBeNull();
    expect(storages.local.getItem(storageKeys.posthogConsent)).toBeNull();
    expect(storages.local.getItem("unrelated")).toBe("keep");
    expect(storages.session.getItem(`ph_${KEY}_window_id`)).toBeNull();
    expect(identified.at(-1)).toBe(false);
  });

  it("grants consent with no held user without identifying", () => {
    start();

    emitConsent(true);

    expect(fake.identifyCalls).toEqual([]);
  });
});

describe("startPosthogRuntime replay and funnel filter", () => {
  it("stops replay off the funnel and drops off-funnel events", () => {
    fake.consentGranted = true;
    const { runtime } = start();
    const [beforeSend] = loadedConfig().before_send;
    const event = { event: "$pageview" };

    expect(beforeSend?.(event)).toBe(event);

    setPath("/automark/settings");
    runtime.syncRoute();

    expect(fake.recording).toBe(false);
    expect(beforeSend?.(event)).toBeNull();
  });
});

describe("startPosthogRuntime identity", () => {
  it("identifies a user and resets before identifying a different one", () => {
    fake.consentGranted = true;
    const { runtime } = start();

    runtime.identify(USER);
    runtime.identify(USER);

    expect(fake.resets).toBe(0);

    runtime.identify(OTHER_USER);

    expect(fake.resets).toBe(1);
    expect(fake.distinctId).toBe(OTHER_USER.id);
  });

  it("resets and reports unidentified only with consent", () => {
    fake.consentGranted = true;
    const { identified, runtime } = start();
    runtime.identify(USER);

    runtime.reset();

    expect(fake.resets).toBe(1);
    expect(identified.at(-1)).toBe(false);
  });

  it("does nothing on reset without consent", () => {
    const { identified, runtime } = start();

    runtime.reset();

    expect(fake.resets).toBe(0);
    expect(identified).toEqual([false]);
  });

  it("resets when the session user changes away from the identified user", () => {
    fake.consentGranted = true;
    const { runtime } = start();
    runtime.identify(USER);

    runtime.syncSessionUser(USER.id);

    expect(fake.resets).toBe(0);

    runtime.syncSessionUser(null);

    expect(fake.resets).toBe(1);
  });

  it("forgets a held user whose session ended before consent", () => {
    const { runtime } = start();
    runtime.identify(USER);

    runtime.syncSessionUser(USER.id);
    runtime.syncSessionUser(OTHER_USER.id);
    emitConsent(true);

    expect(fake.identifyCalls).toEqual([]);
  });

  it("leaves an anonymous visitor alone on a session sync", () => {
    fake.consentGranted = true;
    const { runtime } = start();

    runtime.syncSessionUser(null);

    expect(fake.resets).toBe(0);
  });
});

describe("startPosthogRuntime capture", () => {
  it("captures with the current url when known and without it otherwise", () => {
    fake.consentGranted = true;
    const { runtime } = start();
    const timestamp = new Date("2026-12-13T00:00:00Z");

    runtime.capture(
      "signup_completed",
      { invited: false, method: "email" },
      {
        currentUrl: "https://automark.example/signup",
        timestamp,
      },
    );
    runtime.capture(
      "signup_completed",
      { invited: false, method: "email" },
      { currentUrl: null, timestamp },
    );

    expect(fake.captures).toEqual([
      {
        event: "signup_completed",
        options: { timestamp },
        properties: {
          $current_url: "https://automark.example/signup",
          invited: false,
          method: "email",
        },
      },
      {
        event: "signup_completed",
        options: { timestamp },
        properties: { invited: false, method: "email" },
      },
    ]);
  });
});

describe("startPosthogRuntime session id", () => {
  it("is the PostHog session only while the visitor consents", () => {
    const { runtime } = start();

    expect(runtime.sessionId()).toBeUndefined();

    emitConsent(true);

    expect(runtime.sessionId()).toBe("session-1");
  });

  it("is absent while PostHog has no session yet", () => {
    fake.consentGranted = true;
    fake.sessionId = "";

    const { runtime } = start();

    expect(runtime.sessionId()).toBeUndefined();
  });
});
