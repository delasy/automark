"use client";

import { routes } from "@automark/shared/constants";
import { Button, cn, Link, Text } from "@automark/ui";
import { useEffect, useRef } from "react";

interface CookieConsentPopupProps {
  onAcceptAll: () => void;
  onCustomize: () => void;
  onRejectAll: () => void;
}

const CONSENT_HEIGHT_PROPERTY = "--consent-height";
const ACTION_CLASS = cn("min-h-11 sm:min-h-0");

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
        "fixed inset-x-0 bottom-0 z-50 bg-bg-elevated shadow-popover",
        "px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]",
        "sm:inset-x-auto sm:right-4 sm:bottom-[max(1rem,env(safe-area-inset-bottom))]",
        "sm:w-88 sm:rounded-lg sm:p-4",
        "flex flex-col gap-3",
        "motion-safe:animate-consent-in",
      )}
    >
      <div className="flex flex-col gap-1">
        <span className="font-mono text-xs tracking-label text-fg-muted uppercase">Cookies</span>

        <Text className="text-fg-muted">
          We use cookies for analytics and to remember your preferences. See our{" "}
          <Link
            className="text-fg underline underline-offset-2 transition-colors hover:text-fg-muted"
            href={routes.privacy}
          >
            privacy policy
          </Link>
          .
        </Text>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          className={cn("mr-auto", ACTION_CLASS)}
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
