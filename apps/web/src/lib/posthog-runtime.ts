import { posthogConfig } from "@automark/shared/constants";
import { isAnalyticsFunnelPath } from "@automark/shared/utils";
import posthog, { type CaptureResult } from "posthog-js";
import type { AnalyticsLanding, AnalyticsRuntime, AnalyticsUser } from "./analytics";
import { isAnalyticsConsentGranted, subscribeConsentUpdates } from "./consent";
import { storageKeys } from "./storage-keys";

const CONSENT_STORAGE_KEY = storageKeys.posthogConsent;
const CONSENT_GRANTED_VALUE = "1";

const USER_STATE_PROPERTY = "$user_state";
const IDENTIFIED_USER_STATE = "identified";

const LANDING_URL_PROPERTY = "landing_url";

const LANDING_CAMPAIGN_PARAMS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "gclid",
  "gad_source",
  "gbraid",
  "wbraid",
  "fbclid",
  "msclkid",
  "li_fat_id",
  "ttclid",
  "twclid",
] as const;

interface PosthogRuntimeOptions {
  key: string;
  landing: AnalyticsLanding | null;
  onIdentifiedChange: (identified: boolean) => void;
}

function writePosthogConsent(granted: boolean): void {
  try {
    if (granted) {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, CONSENT_GRANTED_VALUE);
    } else {
      window.localStorage.removeItem(CONSENT_STORAGE_KEY);
    }
  } catch {
    // Storage is blocked: PostHog falls back to memory and stays cookieless.
  }
}

function clearPosthogStorage(key: string): void {
  const prefix = `ph_${key}`;

  try {
    for (const storage of [window.localStorage, window.sessionStorage]) {
      for (const name of Object.keys(storage)) {
        if (name.startsWith(prefix) || name === CONSENT_STORAGE_KEY) {
          storage.removeItem(name);
        }
      }
    }
  } catch {
    // Storage is blocked, so there's nothing to clear.
  }
}

function isOnFunnelPage(): boolean {
  return isAnalyticsFunnelPath(window.location.pathname);
}

function dropOffFunnelEvent(result: CaptureResult | null): CaptureResult | null {
  return isOnFunnelPage() ? result : null;
}

function landingSessionProperties(landing: AnalyticsLanding): Record<string, string> {
  const params = new URL(landing.url).searchParams;
  const properties: Record<string, string> = { [LANDING_URL_PROPERTY]: landing.url };

  for (const name of LANDING_CAMPAIGN_PARAMS) {
    const value = params.get(name);

    if (value !== null && value !== "") {
      properties[name] = value;
    }
  }

  return properties;
}

function registerLanding(landing: AnalyticsLanding | null): void {
  if (landing !== null && posthog.getSessionProperty(LANDING_URL_PROPERTY) === undefined) {
    posthog.register_for_session(landingSessionProperties(landing));
  }
}

export function startPosthogRuntime({
  key,
  landing,
  onIdentifiedChange,
}: PosthogRuntimeOptions): AnalyticsRuntime {
  let consentGranted = isAnalyticsConsentGranted(document.cookie);
  let sessionUser: AnalyticsUser | null = null;

  const syncReplay = (): void => {
    if (consentGranted && isOnFunnelPage()) {
      posthog.startSessionRecording();
    } else {
      posthog.stopSessionRecording();
    }
  };

  const isIdentified = (): boolean =>
    posthog.get_property(USER_STATE_PROPERTY) === IDENTIFIED_USER_STATE;

  const reportIdentified = (): void => {
    onIdentifiedChange(consentGranted && isIdentified());
  };

  const reset = (): void => {
    sessionUser = null;

    if (consentGranted) {
      posthog.reset();
      reportIdentified();
    }
  };

  const identifyUser = ({ email, id, name }: AnalyticsUser): void => {
    if (isIdentified() && posthog.get_distinct_id() !== id) {
      posthog.reset();
    }

    posthog.identify(id, { email, name });
  };

  const syncSessionUser = (userId: string | null): void => {
    if (sessionUser !== null && sessionUser.id !== userId) {
      sessionUser = null;
    }

    if (consentGranted && isIdentified() && posthog.get_distinct_id() !== userId) {
      reset();
    }
  };

  const setConsent = (granted: boolean): void => {
    if (granted === consentGranted) {
      return;
    }

    consentGranted = granted;

    if (granted) {
      posthog.opt_in_capturing({ captureEventName: false });
      registerLanding(landing);

      if (sessionUser !== null) {
        identifyUser(sessionUser);
      }
    } else {
      posthog.stopSessionRecording();
      posthog.opt_out_capturing();
      posthog.clear_opt_in_out_capturing();
      clearPosthogStorage(key);
    }

    syncReplay();
    reportIdentified();
  };

  writePosthogConsent(consentGranted);

  posthog.init(key, {
    api_host: posthogConfig.API_PATH,
    ui_host: posthogConfig.UI_HOST,
    defaults: "2026-08-30",
    autocapture: true,
    before_send: [dropOffFunnelEvent],
    capture_dead_clicks: true,
    capture_exceptions: false,
    capture_heatmaps: true,
    capture_pageleave: true,
    capture_pageview: posthogConfig.CAPTURE_PAGEVIEW,
    capture_performance: { network_timing: true, web_vitals: true },
    consent_persistence_name: CONSENT_STORAGE_KEY,
    cookieless_mode: "on_reject",
    cross_subdomain_cookie: false,
    advanced_disable_feature_flags: true,
    advanced_disable_feature_flags_on_first_load: true,
    disable_conversations: true,
    disable_product_tours: true,
    disable_session_recording: true,
    disable_surveys: true,
    disable_web_experiments: true,
    loaded: () => {
      registerLanding(landing);
      syncReplay();
      reportIdentified();
    },
    opt_out_capturing_by_default: true,
    person_profiles: "identified_only",
    rageclick: true,
    secure_cookie: true,
    session_recording: {
      captureJsonLd: false,
    },
    __extensionClasses: { toolbar: undefined },
  });

  subscribeConsentUpdates((choices) => setConsent(choices.analytics));

  return {
    capture: (event, properties, { currentUrl, timestamp }) => {
      posthog.capture(
        event,
        currentUrl === null ? { ...properties } : { ...properties, $current_url: currentUrl },
        { timestamp },
      );
    },
    identify: (user) => {
      sessionUser = user;

      if (consentGranted) {
        identifyUser(user);
      }
    },
    reset,
    sessionId: () => {
      const sessionId = consentGranted ? posthog.get_session_id() : "";

      return sessionId === "" ? undefined : sessionId;
    },
    syncRoute: syncReplay,
    syncSessionUser,
  };
}
