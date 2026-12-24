"use client";

import { useCallback, useRef, useState, type RefObject } from "react";
import type { TurnstileFailure, TurnstileHandle } from "./useTurnstile";

export const TURNSTILE_ERROR = "Couldn't verify you're human, try again.";

const ERROR_BY_FAILURE: Readonly<Record<TurnstileFailure, string>> = {
  challenge: TURNSTILE_ERROR,
  load: "Couldn't load the human check. Turn off any ad blocker, then reload the page.",
};

interface UseTurnstileTokenArgs {
  setError: (message: string) => void;
}

interface UseTurnstileTokenResult {
  clearToken: () => void;
  onTurnstileError: (failure: TurnstileFailure) => void;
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

  const onTurnstileError = useCallback(
    (failure: TurnstileFailure) => {
      setTurnstileToken(null);
      setError(ERROR_BY_FAILURE[failure]);
    },
    [setError],
  );

  const clearToken = useCallback(() => {
    setTurnstileToken(null);
  }, []);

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
