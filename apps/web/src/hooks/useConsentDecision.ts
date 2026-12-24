"use client";

import { useMutation } from "@tanstack/react-query";
import { useEffect } from "react";
import { toast } from "sonner";
import { FRESH_SESSION } from "../lib/auth-client";
import { reportError } from "../lib/error-reporting";
import { sendConsentDecision, type ConsentOutcome } from "../lib/oauth-consent";
import { useSession } from "./useSession";

interface UseConsentDecisionResult {
  decide: (accept: boolean) => void;
  isAllowing: boolean;
  isExpired: boolean;
  isSending: boolean;
}

export function useConsentDecision(): UseConsentDecisionResult {
  const { refetch: refetchSession } = useSession();

  const {
    data: outcome,
    isPending,
    mutate,
    reset,
    variables: accepted,
  } = useMutation<ConsentOutcome, Error, boolean>({
    mutationFn: (accept) => sendConsentDecision(accept, window.location.search.slice(1)),
    onError: (error) => {
      reportError(error, { extra: { stage: "oauth-consent" } });
      toast.error("Couldn't send your answer. Try again.");
    },
    onSuccess: async (result) => {
      if (result === "sentToApp") {
        toast.success("Continue in your app. You can close this page.");
      }

      // The session guard sends a person whose session has ended to sign in and back here.
      if (result === "signedOut") {
        await refetchSession(FRESH_SESSION);
      }
    },
  });

  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        reset();
      }
    };

    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, [reset]);

  const isSending = isPending || outcome === "leaving";

  return {
    decide: mutate,
    isAllowing: isSending && accepted === true,
    isExpired: outcome === "expired",
    isSending,
  };
}
