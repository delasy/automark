"use client";

import { analyticsEvents } from "@automark/shared/constants";
import { isAnalyticsFunnelPath } from "@automark/shared/utils";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { clientEnv } from "../../env/client";
import { useAfterPageData } from "../../hooks/useAfterPageData";
import {
  captureAnalyticsEvent,
  loadAnalytics,
  needsAnalyticsSessionSync,
  snapshotAnalyticsLanding,
  subscribeAnalyticsSessionSync,
  syncAnalyticsRoute,
} from "../../lib/analytics";
import { ANALYTICS_CTA_SELECTOR, readAnalyticsCta } from "../../lib/analytics-cta";
import { runWhenIdle } from "../../lib/run-when-idle";
import { OptionalChunkBoundary } from "../OptionalChunkBoundary";

const AnalyticsSessionSync = dynamic(
  () => import("./AnalyticsSessionSync").then((mod) => mod.AnalyticsSessionSync),
  { ssr: false },
);

const analyticsEnabled = clientEnv.NEXT_PUBLIC_POSTHOG_KEY !== undefined;

function handleCtaClick(event: MouseEvent): void {
  if (!(event.target instanceof Element)) {
    return;
  }

  const cta = event.target.closest<HTMLElement>(ANALYTICS_CTA_SELECTOR);
  const properties = cta === null ? null : readAnalyticsCta(cta);

  if (properties !== null) {
    captureAnalyticsEvent(analyticsEvents.ctaClicked, properties);
  }
}

function readNoSessionSync(): boolean {
  return false;
}

function FunnelAnalytics() {
  const pathname = usePathname();
  const isAfterPageData = useAfterPageData();
  const needsSessionSync = useSyncExternalStore(
    subscribeAnalyticsSessionSync,
    needsAnalyticsSessionSync,
    readNoSessionSync,
  );

  useEffect(() => {
    snapshotAnalyticsLanding();
    document.addEventListener("click", handleCtaClick, { capture: true });

    return () => document.removeEventListener("click", handleCtaClick, { capture: true });
  }, []);

  useEffect(() => {
    syncAnalyticsRoute();

    if (!isAfterPageData || !isAnalyticsFunnelPath(pathname)) {
      return;
    }

    return runWhenIdle(loadAnalytics);
  }, [isAfterPageData, pathname]);

  return (
    <OptionalChunkBoundary name="analytics-session-sync">
      {isAfterPageData && isAnalyticsFunnelPath(pathname) && needsSessionSync ? (
        <AnalyticsSessionSync />
      ) : null}
    </OptionalChunkBoundary>
  );
}

export function AnalyticsLoader() {
  return analyticsEnabled ? <FunnelAnalytics /> : null;
}
