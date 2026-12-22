"use client";

import { isBrowserFetchFailure } from "@automark/shared/utils";
import dynamic from "next/dynamic";
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  fetchRequiresConsentOptIn,
  FULL_CONSENT,
  NECESSARY_ONLY_CONSENT,
  pushConsentUpdate,
  readConsentRegionOptIn,
  readStoredConsent,
  writeConsentCookie,
  writeConsentRegionCookie,
  type ConsentChoices,
} from "../../lib/consent";
import { reportError } from "../../lib/error-reporting";
import { OptionalChunkBoundary } from "../OptionalChunkBoundary";

const CookieConsentPopup = dynamic(
  () => import("./CookieConsentPopup").then((mod) => mod.CookieConsentPopup),
  { ssr: false },
);

const CookiePreferencesHost = dynamic(
  () => import("./CookiePreferencesHost").then((mod) => mod.CookiePreferencesHost),
  { ssr: false },
);

interface ConsentContextValue {
  openPreferences: () => void;
}

const ConsentContext = createContext<ConsentContextValue | null>(null);

interface ConsentProviderProps {
  children: ReactNode;
}

export function ConsentProvider({ children }: Readonly<ConsentProviderProps>) {
  const [storedChoices, setStoredChoices] = useState<ConsentChoices | null>(() =>
    typeof document === "undefined" ? null : readStoredConsent(document.cookie),
  );

  const [requiresOptIn, setRequiresOptIn] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [preferencesMounted, setPreferencesMounted] = useState(false);

  useEffect(() => {
    const cachedOptIn = readConsentRegionOptIn(document.cookie);

    if (cachedOptIn !== null) {
      setRequiresOptIn(cachedOptIn);
      return;
    }

    const controller = new AbortController();

    fetchRequiresConsentOptIn(controller.signal)
      .then(
        (fetchedOptIn) => {
          writeConsentRegionCookie(fetchedOptIn);
          setRequiresOptIn(fetchedOptIn);

          if (!fetchedOptIn && readStoredConsent(document.cookie) === null) {
            pushConsentUpdate(FULL_CONSENT);
          }
        },
        (error: unknown) => {
          setRequiresOptIn(true);

          if (controller.signal.aborted || isBrowserFetchFailure(error)) {
            return;
          }

          reportError(error, { extra: { stage: "consent-region" } });
        },
      )
      .catch((error: unknown) => {
        reportError(error, { extra: { stage: "consent-region-apply" } });
      });

    return () => controller.abort();
  }, []);

  const popupVisible = storedChoices === null && requiresOptIn;
  const effectiveChoices = storedChoices ?? (requiresOptIn ? NECESSARY_ONLY_CONSENT : FULL_CONSENT);

  const storeChoices = useCallback((choices: ConsentChoices) => {
    writeConsentCookie(choices);
    pushConsentUpdate(choices);
    setStoredChoices(choices);
  }, []);

  const applyChoices = useCallback(
    (choices: ConsentChoices) => {
      storeChoices(choices);
      setPreferencesOpen(false);
    },
    [storeChoices],
  );

  const acceptAll = useCallback(() => applyChoices(FULL_CONSENT), [applyChoices]);
  const rejectAll = useCallback(() => applyChoices(NECESSARY_ONLY_CONSENT), [applyChoices]);
  const openPreferences = useCallback(() => {
    setPreferencesMounted(true);
    setPreferencesOpen(true);
  }, []);
  const closePreferences = useCallback(() => setPreferencesOpen(false), []);

  const contextValue = useMemo<ConsentContextValue>(() => ({ openPreferences }), [openPreferences]);

  return (
    <ConsentContext.Provider value={contextValue}>
      {children}

      <OptionalChunkBoundary name="cookie-consent-popup">
        {popupVisible ? (
          <CookieConsentPopup
            onAcceptAll={acceptAll}
            onCustomize={openPreferences}
            onRejectAll={rejectAll}
          />
        ) : null}
      </OptionalChunkBoundary>

      <OptionalChunkBoundary name="cookie-preferences-host">
        {preferencesMounted ? (
          <CookiePreferencesHost
            initialChoices={effectiveChoices}
            onClose={closePreferences}
            onSave={storeChoices}
            open={preferencesOpen}
          />
        ) : null}
      </OptionalChunkBoundary>
    </ConsentContext.Provider>
  );
}

export function useConsent(): ConsentContextValue {
  const ctx = use(ConsentContext);

  if (!ctx) {
    throw new Error("useConsent must be used inside <ConsentProvider>");
  }

  return ctx;
}
