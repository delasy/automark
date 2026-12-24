"use client";

import { useCallback, useState } from "react";

export const TURNSTILE_ERROR = "Couldn't verify you're human, try again.";

interface UseTurnstileTokenArgs {
  setError: (message: string) => void;
}

interface UseTurnstileTokenResult {
  clearToken: () => void;
  onTurnstileError: () => void;
  onTurnstileToken: (token: string) => void;
  turnstileToken: string | null;
}

export function useTurnstileToken({ setError }: UseTurnstileTokenArgs): UseTurnstileTokenResult {
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);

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

  return { clearToken, onTurnstileError, onTurnstileToken, turnstileToken };
}
