import { time } from "@automark/shared/constants";
import Cookies from "js-cookie";
import * as z from "zod";

const SECONDS_PER_DAY = time.ONE_DAY / time.ONE_SECOND;

export const CONSENT_COOKIE_NAME = "automark-consent";
export const CONSENT_VERSION = 1;
export const CONSENT_COOKIE_MAX_AGE_SECONDS = 365 * SECONDS_PER_DAY;

export const CONSENT_REGION_COOKIE_NAME = "automark-consent-region";
export const CONSENT_REGION_OPT_OUT_VALUE = "opt-out";
const CONSENT_REGION_ENDPOINT = "/api/consent-region";
const CONSENT_REGION_OPT_IN_VALUE = "opt-in";
const CONSENT_REGION_COOKIE_MAX_AGE_SECONDS = SECONDS_PER_DAY;

export interface ConsentChoices {
  analytics: boolean;
  marketing: boolean;
  preference: boolean;
}

export type ConsentCategory = keyof ConsentChoices;

export const FULL_CONSENT: ConsentChoices = {
  analytics: true,
  marketing: true,
  preference: true,
};

export const NECESSARY_ONLY_CONSENT: ConsentChoices = {
  analytics: false,
  marketing: false,
  preference: false,
};

type ConsentSignalState = "denied" | "granted";

export type ConsentSignal =
  | "ad_personalization"
  | "ad_storage"
  | "ad_user_data"
  | "analytics_storage"
  | "functionality_storage"
  | "personalization_storage"
  | "security_storage";

export type ConsentSignalStates = Record<ConsentSignal, ConsentSignalState>;

declare global {
  interface Window {
    gtag?: Gtag.Gtag;
  }
}

export function consentSignalStates(choices: ConsentChoices): ConsentSignalStates {
  const state = (granted: boolean): ConsentSignalState => (granted ? "granted" : "denied");

  return {
    ad_personalization: state(choices.marketing),
    ad_storage: state(choices.marketing),
    ad_user_data: state(choices.marketing),
    analytics_storage: state(choices.analytics),
    functionality_storage: state(choices.preference),
    personalization_storage: state(choices.preference),
    security_storage: "granted",
  };
}

export type ConsentUpdateListener = (choices: ConsentChoices) => void;

const consentUpdateListeners = new Set<ConsentUpdateListener>();

export function subscribeConsentUpdates(listener: ConsentUpdateListener): () => void {
  consentUpdateListeners.add(listener);
  return () => consentUpdateListeners.delete(listener);
}

export function pushConsentUpdate(choices: ConsentChoices): void {
  window.gtag?.("consent", "update", consentSignalStates(choices));

  for (const listener of consentUpdateListeners) {
    listener(choices);
  }
}

const ConsentCookieSchema = z.object({
  analytics: z.boolean(),
  marketing: z.boolean(),
  preference: z.boolean(),
  ts: z.number(),
  v: z.number(),
});

type ConsentCookiePayload = z.infer<typeof ConsentCookieSchema>;

function buildConsentCookiePayload(choices: ConsentChoices): ConsentCookiePayload {
  return {
    analytics: choices.analytics,
    marketing: choices.marketing,
    preference: choices.preference,
    ts: Date.now(),
    v: CONSENT_VERSION,
  };
}

export function serializeConsentCookieValue(choices: ConsentChoices): string {
  return encodeURIComponent(JSON.stringify(buildConsentCookiePayload(choices)));
}

export function writeConsentCookie(choices: ConsentChoices): void {
  Cookies.set(CONSENT_COOKIE_NAME, JSON.stringify(buildConsentCookiePayload(choices)), {
    expires: CONSENT_COOKIE_MAX_AGE_SECONDS / SECONDS_PER_DAY,
    path: "/",
    sameSite: "lax",
    secure: window.location.protocol === "https:",
  });
}

export function parseConsentCookie(rawValue: string | null | undefined): ConsentChoices | null {
  if (rawValue === null || rawValue === undefined || rawValue === "") {
    return null;
  }

  let decoded: unknown;

  try {
    decoded = JSON.parse(decodeURIComponent(rawValue));
  } catch {
    return null;
  }

  const parsed = ConsentCookieSchema.safeParse(decoded);

  if (!parsed.success) {
    return null;
  }

  const { analytics, marketing, preference, ts, v } = parsed.data;

  if (v < CONSENT_VERSION || ts + CONSENT_COOKIE_MAX_AGE_SECONDS * time.ONE_SECOND <= Date.now()) {
    return null;
  }

  return { analytics, marketing, preference };
}

function readCookieValue(cookieString: string, name: string): string | null {
  for (const part of cookieString.split("; ")) {
    const separatorIndex = part.indexOf("=");

    if (separatorIndex !== -1 && part.slice(0, separatorIndex) === name) {
      return part.slice(separatorIndex + 1);
    }
  }

  return null;
}

export function readStoredConsent(cookieString: string): ConsentChoices | null {
  return parseConsentCookie(readCookieValue(cookieString, CONSENT_COOKIE_NAME));
}

export function readConsentRegionOptIn(cookieString: string): boolean | null {
  const value = readCookieValue(cookieString, CONSENT_REGION_COOKIE_NAME);

  if (value === CONSENT_REGION_OPT_IN_VALUE) {
    return true;
  }

  if (value === CONSENT_REGION_OPT_OUT_VALUE) {
    return false;
  }

  return null;
}

export function isAnalyticsConsentGranted(cookieString: string): boolean {
  const stored = readStoredConsent(cookieString);

  return stored === null ? readConsentRegionOptIn(cookieString) === false : stored.analytics;
}

export function writeConsentRegionCookie(requiresOptIn: boolean): void {
  const value = requiresOptIn ? CONSENT_REGION_OPT_IN_VALUE : CONSENT_REGION_OPT_OUT_VALUE;

  Cookies.set(CONSENT_REGION_COOKIE_NAME, value, {
    expires: CONSENT_REGION_COOKIE_MAX_AGE_SECONDS / SECONDS_PER_DAY,
    path: "/",
    sameSite: "lax",
    secure: window.location.protocol === "https:",
  });
}

const ConsentRegionResponseSchema = z.object({
  data: z.object({ requiresOptIn: z.boolean() }),
  success: z.literal(true),
});

export async function fetchRequiresConsentOptIn(signal: AbortSignal): Promise<boolean> {
  const response = await fetch(CONSENT_REGION_ENDPOINT, { signal });

  if (!response.ok) {
    throw new Error(`Failed to load the consent region (status ${response.status})`);
  }

  const parsed = ConsentRegionResponseSchema.safeParse(await response.json());

  if (!parsed.success) {
    throw new Error("Failed to parse the consent region response");
  }

  return parsed.data.data.requiresOptIn;
}

const OPT_IN_COUNTRIES = new Set([
  "AT",
  "BE",
  "BG",
  "BR",
  "CA",
  "CH",
  "CN",
  "CY",
  "CZ",
  "DE",
  "DK",
  "EE",
  "ES",
  "FI",
  "FR",
  "GB",
  "GR",
  "HR",
  "HU",
  "IE",
  "IS",
  "IT",
  "KR",
  "LI",
  "LT",
  "LU",
  "LV",
  "MT",
  "NL",
  "NO",
  "PL",
  "PT",
  "RO",
  "SA",
  "SE",
  "SI",
  "SK",
  "ZA",
]);

const UNKNOWN_COUNTRY_CODES = new Set(["XX", "T1"]);

export function requiresConsentOptIn(country: string | null): boolean {
  if (country === null) {
    return true;
  }

  const normalized = country.trim().toUpperCase();

  if (normalized.length !== 2 || UNKNOWN_COUNTRY_CODES.has(normalized)) {
    return true;
  }

  return OPT_IN_COUNTRIES.has(normalized);
}
