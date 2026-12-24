"use client";

import { postSignInPath } from "@huglead/shared/utils";
import { useCallback, useEffect, useState } from "react";
import { sendVerificationEmail } from "../lib/auth-client";
import { currentPagePath } from "../lib/current-page-path";

const COOLDOWN_SECONDS = 30;

export type ResendStatus = "idle" | "sending" | "sent" | "error";

interface UseResendVerificationArgs {
  email: string;
  getVerifiedRedirectUrl?: () => string;
}

export interface UseResendVerificationResult {
  cooldown: number;
  resend: () => void;
  status: ResendStatus;
}

function currentPageRedirectUrl(): string {
  return `${window.location.origin}${postSignInPath(currentPagePath())}`;
}

export function useResendVerification({
  email,
  getVerifiedRedirectUrl = currentPageRedirectUrl,
}: UseResendVerificationArgs): UseResendVerificationResult {
  const [status, setStatus] = useState<ResendStatus>("idle");
  const [cooldown, setCooldown] = useState(0);
  const [statusEmail, setStatusEmail] = useState(email);

  if (statusEmail !== email) {
    setStatusEmail(email);
    setStatus("idle");
    setCooldown(0);
  }

  useEffect(() => {
    if (cooldown <= 0) {
      return undefined;
    }

    const timer = setTimeout(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1_000);

    return () => clearTimeout(timer);
  }, [cooldown]);

  const resend = useCallback(async () => {
    if (cooldown > 0 || status === "sending" || email.length === 0) {
      return;
    }

    setStatus("sending");

    try {
      const { error } = await sendVerificationEmail({
        email,
        callbackURL: getVerifiedRedirectUrl(),
      });

      if (error) {
        setStatus("error");
        return;
      }
    } catch (err) {
      setStatus("error");
      throw err;
    }

    setStatus("sent");
    setCooldown(COOLDOWN_SECONDS);
  }, [cooldown, email, getVerifiedRedirectUrl, status]);

  return { cooldown, resend, status };
}
