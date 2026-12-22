"use client";

import { analyticsEvents, type TeamPlanKey } from "@automark/shared/constants";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { captureAnalyticsEvent } from "../lib/analytics";
import type { OnboardingSetupOutcome } from "../lib/onboarding-setup";
import { invalidateTeamsData } from "../lib/teams-cache";

interface UseOnboardingActivationCompletionOptions {
  activationPending: boolean;
  activePlan: TeamPlanKey | null;
  clearActivationPending: () => void;
  loading: boolean;
  outcome: OnboardingSetupOutcome;
  teamId: string;
}

export function useOnboardingActivationCompletion({
  activationPending,
  activePlan,
  clearActivationPending,
  loading,
  outcome,
  teamId,
}: UseOnboardingActivationCompletionOptions): void {
  const queryClient = useQueryClient();
  const activationHandled = useRef(false);

  useEffect(() => {
    if (loading) {
      return;
    }

    if (outcome !== "activated") {
      activationHandled.current = false;
      return;
    }

    if (activationHandled.current) {
      return;
    }

    activationHandled.current = true;

    if (activationPending && activePlan !== null) {
      captureAnalyticsEvent(analyticsEvents.onboardingCompleted, {
        plan: activePlan,
        team_id: teamId,
      });
    }

    clearActivationPending();
    void invalidateTeamsData(queryClient);
  }, [
    activationPending,
    activePlan,
    clearActivationPending,
    loading,
    outcome,
    queryClient,
    teamId,
  ]);
}
