"use client";

import { routes } from "@huglead/shared/constants";
import { Button, cn, Link, Text } from "@huglead/ui";
import { useEffect, useRef } from "react";

interface CookieConsentPopupProps {
  onAcceptAll: () => void;
  onCustomize: () => void;
  onRejectAll: () => void;
}

const CONSENT_HEIGHT_PROPERTY = "--consent-height";
const ACTION_CLASS = cn("min-h-11 md:min-h-0");

function preloadPreferencesModal(): void {
  void import("./CookiePreferencesModal");
}

function occupiedHeight(panel: HTMLElement): number {
  const bottomInset = Number.parseFloat(window.getComputedStyle(panel).bottom);
  return panel.offsetHeight + (Number.isFinite(bottomInset) ? Math.max(0, bottomInset) : 0);
}

export function CookieConsentPopup({
  onAcceptAll,
  onCustomize,
  onRejectAll,
}: Readonly<CookieConsentPopupProps>) {
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const panel = panelRef.current;

    if (panel === null) {
      return;
    }

    const root = document.documentElement;

    const publishHeight = () => {
      root.style.setProperty(CONSENT_HEIGHT_PROPERTY, `${Math.round(occupiedHeight(panel))}px`);
    };

    publishHeight();

    const observer = new ResizeObserver(publishHeight);
    observer.observe(panel);
    window.addEventListener("resize", publishHeight);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", publishHeight);
      root.style.removeProperty(CONSENT_HEIGHT_PROPERTY);
    };
  }, []);

  return (
    <aside
      ref={panelRef}
      aria-label="Cookie consent"
      className={cn(
        "fixed inset-x-0 bottom-0 z-50 bg-bg shadow-popover",
        "px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]",
        "md:inset-x-auto md:right-4 md:bottom-[max(1rem,env(safe-area-inset-bottom))]",
        "md:w-164 md:rounded-dialog md:px-5 md:py-3.5",
        "flex flex-col gap-3.5 md:flex-row md:items-center md:gap-5",
        "motion-safe:animate-consent-in",
      )}
    >
      <Text className="text-fg-muted md:min-w-0 md:flex-1">
        We use cookies for analytics and to remember your preferences. See our{" "}
        <Link className="font-medium" href={routes.privacy}>
          privacy policy
        </Link>
        .
      </Text>

      <div className="flex flex-wrap items-center justify-end gap-2 md:flex-nowrap">
        <Button
          className={cn("mr-auto -ml-3", ACTION_CLASS)}
          color="neutral"
          onClick={onCustomize}
          onFocus={preloadPreferencesModal}
          onMouseEnter={preloadPreferencesModal}
          size="sm"
          variant="plain"
        >
          Customize
        </Button>

        <Button
          className={ACTION_CLASS}
          color="neutral"
          onClick={onRejectAll}
          size="sm"
          variant="outline"
        >
          Reject all
        </Button>

        <Button className={ACTION_CLASS} onClick={onAcceptAll} size="sm">
          Accept all
        </Button>
      </div>
    </aside>
  );
}
