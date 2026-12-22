// @vitest-environment happy-dom
import { httpStatus, time } from "@automark/shared/constants";
import fc from "fast-check";
import Cookies from "js-cookie";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CONSENT_COOKIE_NAME,
  CONSENT_REGION_COOKIE_NAME,
  FULL_CONSENT,
  NECESSARY_ONLY_CONSENT,
  consentSignalStates,
  fetchRequiresConsentOptIn,
  isAnalyticsConsentGranted,
  parseConsentCookie,
  pushConsentUpdate,
  readConsentRegionOptIn,
  readStoredConsent,
  requiresConsentOptIn,
  serializeConsentCookieValue,
  subscribeConsentUpdates,
  writeConsentCookie,
  writeConsentRegionCookie,
} from "../../src/lib/consent";

const ANALYTICS_ONLY = { analytics: true, marketing: false, preference: false };

function cookieValue(payload: unknown): string {
  return encodeURIComponent(JSON.stringify(payload));
}

afterEach(() => {
  Cookies.remove(CONSENT_COOKIE_NAME, { path: "/" });
  Cookies.remove(CONSENT_REGION_COOKIE_NAME, { path: "/" });
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("consentSignalStates", () => {
  it("maps each category to its Google consent signals, always granting security storage", () => {
    expect(consentSignalStates({ analytics: true, marketing: false, preference: true })).toEqual({
      ad_personalization: "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      analytics_storage: "granted",
      functionality_storage: "granted",
      personalization_storage: "granted",
      security_storage: "granted",
    });
    expect(consentSignalStates(NECESSARY_ONLY_CONSENT).security_storage).toBe("granted");
    expect(consentSignalStates(FULL_CONSENT).ad_storage).toBe("granted");
  });
});

describe("pushConsentUpdate", () => {
  it("sends the update to gtag and every subscriber until it unsubscribes", () => {
    const gtagCalls: unknown[][] = [];
    vi.stubGlobal("gtag", (...args: unknown[]) => {
      gtagCalls.push(args);
    });
    const received: unknown[] = [];
    const unsubscribe = subscribeConsentUpdates((choices) => received.push(choices));

    pushConsentUpdate(FULL_CONSENT);
    unsubscribe();
    pushConsentUpdate(NECESSARY_ONLY_CONSENT);

    expect(received).toEqual([FULL_CONSENT]);
    expect(gtagCalls[0]).toEqual(["consent", "update", consentSignalStates(FULL_CONSENT)]);
  });

  it("still notifies subscribers when gtag is not loaded", () => {
    const received: unknown[] = [];
    const unsubscribe = subscribeConsentUpdates((choices) => received.push(choices));

    pushConsentUpdate(ANALYTICS_ONLY);
    unsubscribe();

    expect(received).toEqual([ANALYTICS_ONLY]);
  });
});

describe("consent cookie", () => {
  it("round-trips choices through the serialized value", () => {
    fc.assert(
      fc.property(
        fc.record({ analytics: fc.boolean(), marketing: fc.boolean(), preference: fc.boolean() }),
        (choices) => {
          expect(parseConsentCookie(serializeConsentCookieValue(choices))).toEqual(choices);
        },
      ),
    );
  });

  it("writes a cookie the stored-consent reader returns", () => {
    writeConsentCookie(ANALYTICS_ONLY);

    expect(readStoredConsent(document.cookie)).toEqual(ANALYTICS_ONLY);
  });

  it("rejects missing, malformed, invalid, outdated and expired values", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-01T00:00:00Z"));
    const now = Date.now();

    expect(parseConsentCookie(null)).toBeNull();
    expect(parseConsentCookie(undefined)).toBeNull();
    expect(parseConsentCookie("")).toBeNull();
    expect(parseConsentCookie("%E0%A4%A")).toBeNull();
    expect(parseConsentCookie("not-json")).toBeNull();
    expect(parseConsentCookie(cookieValue({ analytics: "yes" }))).toBeNull();
    expect(parseConsentCookie(cookieValue({ ...ANALYTICS_ONLY, ts: now, v: 0 }))).toBeNull();
    expect(
      parseConsentCookie(cookieValue({ ...ANALYTICS_ONLY, ts: now - 365 * time.ONE_DAY, v: 1 })),
    ).toBeNull();
    expect(
      parseConsentCookie(cookieValue({ ...ANALYTICS_ONLY, ts: now - 364 * time.ONE_DAY, v: 1 })),
    ).toEqual(ANALYTICS_ONLY);
  });

  it("reads the consent cookie out of a cookie string with other cookies", () => {
    const value = serializeConsentCookieValue(FULL_CONSENT);

    expect(readStoredConsent(`flag; other=1; ${CONSENT_COOKIE_NAME}=${value}`)).toEqual(
      FULL_CONSENT,
    );
    expect(readStoredConsent("other=1")).toBeNull();
  });
});

describe("consent region", () => {
  it("reads the region cookie's opt-in, opt-out or absence", () => {
    expect(readConsentRegionOptIn(`${CONSENT_REGION_COOKIE_NAME}=opt-in`)).toBe(true);
    expect(readConsentRegionOptIn(`${CONSENT_REGION_COOKIE_NAME}=opt-out`)).toBe(false);
    expect(readConsentRegionOptIn(`${CONSENT_REGION_COOKIE_NAME}=other`)).toBeNull();
    expect(readConsentRegionOptIn("")).toBeNull();
  });

  it("writes a region cookie the reader returns", () => {
    writeConsentRegionCookie(true);
    expect(readConsentRegionOptIn(document.cookie)).toBe(true);

    writeConsentRegionCookie(false);
    expect(readConsentRegionOptIn(document.cookie)).toBe(false);
  });
});

describe("isAnalyticsConsentGranted", () => {
  it("follows a stored choice over the region", () => {
    const stored = `${CONSENT_COOKIE_NAME}=${serializeConsentCookieValue(NECESSARY_ONLY_CONSENT)}`;

    expect(isAnalyticsConsentGranted(`${stored}; ${CONSENT_REGION_COOKIE_NAME}=opt-out`)).toBe(
      false,
    );
    expect(
      isAnalyticsConsentGranted(
        `${CONSENT_COOKIE_NAME}=${serializeConsentCookieValue(FULL_CONSENT)}`,
      ),
    ).toBe(true);
  });

  it("without a stored choice, grants only in an opt-out region", () => {
    expect(isAnalyticsConsentGranted(`${CONSENT_REGION_COOKIE_NAME}=opt-out`)).toBe(true);
    expect(isAnalyticsConsentGranted(`${CONSENT_REGION_COOKIE_NAME}=opt-in`)).toBe(false);
    expect(isAnalyticsConsentGranted("")).toBe(false);
  });
});

describe("fetchRequiresConsentOptIn", () => {
  it("returns the region's opt-in requirement", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ data: { requiresOptIn: false }, success: true }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchRequiresConsentOptIn(new AbortController().signal)).resolves.toBe(false);
  });

  it("throws on a failed response", async () => {
    vi.stubGlobal(
      "fetch",
      async () => new Response("down", { status: httpStatus.SERVICE_UNAVAILABLE }),
    );

    await expect(fetchRequiresConsentOptIn(new AbortController().signal)).rejects.toThrow(
      `Failed to load the consent region (status ${httpStatus.SERVICE_UNAVAILABLE})`,
    );
  });

  it("throws on an unexpected body", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ success: false }));

    await expect(fetchRequiresConsentOptIn(new AbortController().signal)).rejects.toThrow(
      "Failed to parse the consent region response",
    );
  });
});

describe("requiresConsentOptIn", () => {
  it("requires opt-in for unknown or missing countries", () => {
    expect(requiresConsentOptIn(null)).toBe(true);
    expect(requiresConsentOptIn("XX")).toBe(true);
    expect(requiresConsentOptIn("t1")).toBe(true);
    expect(requiresConsentOptIn("USA")).toBe(true);
  });

  it("requires opt-in for listed countries only", () => {
    expect(requiresConsentOptIn(" de ")).toBe(true);
    expect(requiresConsentOptIn("GB")).toBe(true);
    expect(requiresConsentOptIn("US")).toBe(false);
  });
});
