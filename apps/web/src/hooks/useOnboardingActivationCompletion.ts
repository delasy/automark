"use client";

import { analyticsEvents, hugleadPlan } from "@huglead/shared/constants";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { captureAnalyticsEvent } from "../lib/analytics";
import { invalidateTeamsData } from "../lib/teams-cache";

interface UseOnboardingActivationCompletionOptions {
  activated: boolean;
  activationPending: boolean;
  clearActivationPending: () => void;
  teamId: string;
}

export function useOnboardingActivationCompletion({
  activated,
  activationPending,
  clearActivationPending,
  teamId,
}: UseOnboardingActivationCompletionOptions): void {
  const queryClient = useQueryClient();
  const activationHandled = useRef(false);

  useEffect(() => {
    if (!activated) {
      activationHandled.current = false;
      return;
    }

    if (activationHandled.current) {
      return;
    }

    activationHandled.current = true;

    if (activationPending) {
      captureAnalyticsEvent(analyticsEvents.onboardingCompleted, {
        plan: hugleadPlan.KEY,
        team_id: teamId,
      });
    }

    clearActivationPending();
    void invalidateTeamsData(queryClient);
  }, [activated, activationPending, clearActivationPending, queryClient, teamId]);
}
