"use client";

import { useCallback, useState } from "react";
import { verifyEmail } from "../lib/auth-client";
import {
  EMAIL_CHANGE_LINK_INVALID_MESSAGE,
  emailChangeLinkErrorMessages,
} from "../lib/email-change-link-errors";

export type EmailChangeApprovalStatus = "idle" | "approving" | "approved" | "failed";

interface UseApproveEmailChangeResult {
  approve: () => Promise<void>;
  error: string | null;
  status: EmailChangeApprovalStatus;
}

export function useApproveEmailChange(token: string): UseApproveEmailChangeResult {
  const [status, setStatus] = useState<EmailChangeApprovalStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  const approve = useCallback(async () => {
    setStatus("approving");

    try {
      const { error: approvalError } = await verifyEmail({ query: { token } });

      if (approvalError) {
        setError(
          emailChangeLinkErrorMessages[approvalError.code ?? ""] ??
            EMAIL_CHANGE_LINK_INVALID_MESSAGE,
        );
        setStatus("failed");
        return;
      }
    } catch (err) {
      setStatus("idle");
      throw err;
    }

    setStatus("approved");
  }, [token]);

  return { approve, error, status };
}
