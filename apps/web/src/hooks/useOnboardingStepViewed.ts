import { analyticsEvents, type OnboardingStep } from "@automark/shared/constants";
import { useEffect } from "react";
import { captureAnalyticsEvent } from "../lib/analytics";

export function useOnboardingStepViewed(step: OnboardingStep, teamId: string | null): void {
  useEffect(() => {
    captureAnalyticsEvent(analyticsEvents.onboardingStepViewed, { step, team_id: teamId });
  }, [step, teamId]);
}
