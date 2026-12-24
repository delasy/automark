"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { clientEnv } from "../env/client";
import { reportError } from "../lib/error-reporting";

declare global {
  interface Window {
    turnstile?: Turnstile.Turnstile;
  }
}

const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

const TURNSTILE_FLEXIBLE_MIN_WIDTH_PX = 300;

export type TurnstileFailure = "challenge" | "load";

interface UseTurnstileArgs {
  containerRef: React.RefObject<HTMLDivElement | null>;
  enabled: boolean;
  onError: (failure: TurnstileFailure) => void;
  onToken: (token: string) => void;
}

export interface TurnstileHandle {
  reset: () => void;
}

function appendTurnstileScript(): HTMLScriptElement {
  const script = document.createElement("script");
  script.src = TURNSTILE_SCRIPT_SRC;
  script.async = true;
  script.defer = true;
  script.addEventListener("error", () => script.remove());
  script.addEventListener("load", () => {
    if (window.turnstile === undefined) {
      script.remove();
    }
  });
  document.head.appendChild(script);

  return script;
}

export function useTurnstile({
  containerRef,
  enabled,
  onError,
  onToken,
}: UseTurnstileArgs): TurnstileHandle {
  const [scriptReady, setScriptReady] = useState<boolean>(
    () => typeof window !== "undefined" && Boolean(window.turnstile),
  );

  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }

    if (typeof window === "undefined") {
      return undefined;
    }

    if (window.turnstile) {
      setScriptReady(true);
      return undefined;
    }

    const script =
      document.querySelector<HTMLScriptElement>(`script[src="${TURNSTILE_SCRIPT_SRC}"]`) ??
      appendTurnstileScript();

    const handleError = () => onErrorRef.current("load");
    const handleLoad = () => {
      if (window.turnstile === undefined) {
        handleError();
        return;
      }

      setScriptReady(true);
    };

    script.addEventListener("error", handleError);
    script.addEventListener("load", handleLoad);

    return () => {
      script.removeEventListener("error", handleError);
      script.removeEventListener("load", handleLoad);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !scriptReady) {
      return;
    }

    const turnstile = window.turnstile;
    const container = containerRef.current;

    if (!turnstile || !container) {
      return;
    }

    const widgetId = turnstile.render(container, {
      sitekey: clientEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
      theme: "light",
      size:
        container.getBoundingClientRect().width < TURNSTILE_FLEXIBLE_MIN_WIDTH_PX
          ? "compact"
          : "flexible",
      callback: (token) => onTokenRef.current(token),
      "error-callback": () => onErrorRef.current("challenge"),
      "expired-callback": () => onErrorRef.current("challenge"),
    });

    if (!widgetId) {
      return;
    }

    widgetIdRef.current = widgetId;

    return () => {
      try {
        turnstile.remove(widgetId);
      } catch (err) {
        reportError(err, { extra: { stage: "turnstile-remove" } });
      }

      widgetIdRef.current = null;
    };
  }, [containerRef, enabled, scriptReady]);

  const reset = useCallback(() => {
    if (widgetIdRef.current && window.turnstile) {
      window.turnstile.reset(widgetIdRef.current);
    }
  }, []);

  return { reset };
}
