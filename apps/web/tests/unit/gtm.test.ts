import { time } from "@automark/shared/constants";
import { createContext, runInContext } from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildConsentInitScript, buildGtmLoaderScript, resolveGtmConfig } from "../../src/lib/gtm";

interface GtmEnv {
  NEXT_PUBLIC_GTM_CONTAINER_ID: string | undefined;
  NEXT_PUBLIC_TAG_GATEWAY_PATH: string | undefined;
}

const env = vi.hoisted<GtmEnv>(() => ({
  NEXT_PUBLIC_GTM_CONTAINER_ID: undefined,
  NEXT_PUBLIC_TAG_GATEWAY_PATH: undefined,
}));

vi.mock("../../src/env/client", () => ({ clientEnv: env }));

const DAY_MS = time.ONE_DAY;
const NOW = 1_800_000_000_000;

const DENIED = {
  ad_personalization: "denied",
  ad_storage: "denied",
  ad_user_data: "denied",
  analytics_storage: "denied",
  functionality_storage: "denied",
  personalization_storage: "denied",
  security_storage: "granted",
};

const GRANTED = {
  ad_personalization: "granted",
  ad_storage: "granted",
  ad_user_data: "granted",
  analytics_storage: "granted",
  functionality_storage: "granted",
  personalization_storage: "granted",
  security_storage: "granted",
};

class FrozenDate {
  public static now(): number {
    return NOW;
  }

  public getTime(): number {
    return NOW;
  }
}

interface ScriptElement {
  async?: boolean;
  src?: string;
}

interface PageResult {
  calls: unknown[][];
  inserted: ScriptElement[];
}

function runInPage(script: string, cookie: string): PageResult {
  const dataLayer: unknown[] = [];
  const inserted: ScriptElement[] = [];
  const firstScript = {
    parentNode: {
      insertBefore: (element: ScriptElement) => {
        inserted.push(element);
      },
    },
  };
  const page: Record<string, unknown> = {
    dataLayer,
    document: {
      cookie,
      createElement: (): ScriptElement => ({}),
      getElementsByTagName: () => [firstScript],
    },
    Date: FrozenDate,
  };
  page.window = page;
  runInContext(script, createContext(page));

  return {
    calls: dataLayer.map((entry) =>
      typeof entry === "object" && entry !== null && "length" in entry
        ? Array.from(Object.values(entry))
        : [entry],
    ),
    inserted,
  };
}

function consentCookie(value: unknown): string {
  return `automark-consent=${encodeURIComponent(JSON.stringify(value))}`;
}

describe("resolveGtmConfig", () => {
  beforeEach(() => {
    env.NEXT_PUBLIC_GTM_CONTAINER_ID = undefined;
    env.NEXT_PUBLIC_TAG_GATEWAY_PATH = undefined;
  });

  it("returns null unless both the container id and the gateway path are set", () => {
    expect(resolveGtmConfig()).toBeNull();

    env.NEXT_PUBLIC_GTM_CONTAINER_ID = "GTM-ABC";
    expect(resolveGtmConfig()).toBeNull();

    env.NEXT_PUBLIC_GTM_CONTAINER_ID = undefined;
    env.NEXT_PUBLIC_TAG_GATEWAY_PATH = "/metrics/";
    expect(resolveGtmConfig()).toBeNull();
  });

  it("trims the gateway path's edge slashes", () => {
    env.NEXT_PUBLIC_GTM_CONTAINER_ID = "GTM-ABC";
    env.NEXT_PUBLIC_TAG_GATEWAY_PATH = "//metrics/tags//";

    expect(resolveGtmConfig()).toEqual({ containerId: "GTM-ABC", gatewayPath: "metrics/tags" });
  });
});

describe("buildConsentInitScript", () => {
  const script = buildConsentInitScript();

  it("defaults every non-essential signal to denied without cookies", () => {
    expect(runInPage(script, "").calls).toEqual([["consent", "default", DENIED]]);
  });

  it("defaults to granted in an opt-out region", () => {
    expect(runInPage(script, "other=1; automark-consent-region=opt-out").calls).toEqual([
      ["consent", "default", GRANTED],
    ]);
  });

  it("applies a stored, current consent choice as an update", () => {
    const cookie = consentCookie({
      analytics: true,
      marketing: false,
      preference: true,
      ts: NOW - DAY_MS,
      v: 1,
    });

    expect(runInPage(script, cookie).calls).toEqual([
      ["consent", "default", DENIED],
      [
        "consent",
        "update",
        {
          ad_personalization: "denied",
          ad_storage: "denied",
          ad_user_data: "denied",
          analytics_storage: "granted",
          functionality_storage: "granted",
          personalization_storage: "granted",
          security_storage: "granted",
        },
      ],
    ]);
  });

  it("ignores an expired, outdated, malformed or unparsable stored choice", () => {
    const valid = { analytics: true, marketing: true, preference: true, ts: NOW, v: 1 };
    const cookies = [
      consentCookie({ ...valid, ts: NOW - 366 * DAY_MS }),
      consentCookie({ ...valid, v: 0 }),
      consentCookie({ ...valid, analytics: "yes" }),
      consentCookie(null),
      "automark-consent=%7Bnot-json",
      "automark-consent",
    ];

    for (const cookie of cookies) {
      expect(runInPage(script, cookie).calls).toEqual([["consent", "default", DENIED]]);
    }
  });
});

describe("buildGtmLoaderScript", () => {
  it("loads gtm.js asynchronously through the first-party gateway path", () => {
    const script = buildGtmLoaderScript({ containerId: "GTM-A&B", gatewayPath: "metrics" });
    const { calls, inserted } = runInPage(script, "");

    expect(calls).toEqual([[{ "gtm.start": NOW, event: "gtm.js" }]]);
    expect(inserted).toEqual([{ async: true, src: "/metrics/gtm.js?id=GTM-A%26B" }]);
  });
});
