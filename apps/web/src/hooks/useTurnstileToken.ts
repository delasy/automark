"use client";

import { useCallback, useRef, useState, type RefObject } from "react";
import type { TurnstileHandle } from "./useTurnstile";

export const TURNSTILE_ERROR = "Couldn't verify you're human, try again.";

interface UseTurnstileTokenArgs {
  setError: (message: string) => void;
}

interface UseTurnstileTokenResult {
  clearToken: () => void;
  onTurnstileError: () => void;
  onTurnstileToken: (token: string) => void;
  renewToken: () => void;
  turnstileRef: RefObject<TurnstileHandle | null>;
  turnstileToken: string | null;
}

export function useTurnstileToken({ setError }: UseTurnstileTokenArgs): UseTurnstileTokenResult {
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const turnstileRef = useRef<TurnstileHandle>(null);

  const onTurnstileToken = useCallback((token: string) => {
    setTurnstileToken(token);
  }, []);

  const onTurnstileError = useCallback(() => {
    setTurnstileToken(null);
    setError(TURNSTILE_ERROR);
  }, [setError]);

  const clearToken = useCallback(() => {
    setTurnstileToken(null);
  }, []);

  /** A token works once, and the widget on screen issues another only after a reset. */
  const renewToken = useCallback(() => {
    clearToken();
    turnstileRef.current?.reset();
  }, [clearToken]);

  return {
    clearToken,
    onTurnstileError,
    onTurnstileToken,
    renewToken,
    turnstileRef,
    turnstileToken,
  };
}
