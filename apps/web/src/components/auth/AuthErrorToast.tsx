"use client";

import { withReturnPath } from "@automark/shared/utils";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useAuthRedirect } from "../../hooks/useAuthRedirect";

interface AuthErrorToastProps {
  fallback: string;
  messages: Readonly<Record<string, string>>;
  redirectTo: string;
}

export function AuthErrorToast({ fallback, messages, redirectTo }: Readonly<AuthErrorToastProps>) {
  const searchParams = useSearchParams();
  const { returnPath } = useAuthRedirect();
  const handled = useRef(false);
  const error = searchParams.get("error");

  useEffect(() => {
    if (error === null || handled.current) {
      return;
    }

    handled.current = true;
    toast.error(messages[error] ?? fallback);
    window.history.replaceState(null, "", withReturnPath(redirectTo, returnPath));
  }, [error, fallback, messages, redirectTo, returnPath]);

  return null;
}
