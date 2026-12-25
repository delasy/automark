import { analyticsEvents, type OnboardingStep } from "@huglead/shared/constants";
import { useEffect } from "react";
import { captureAnalyticsEvent } from "../lib/analytics";

export function useOnboardingStepViewed(step: OnboardingStep, organizationId: string): void {
  useEffect(() => {
    captureAnalyticsEvent(analyticsEvents.onboardingStepViewed, {
      step,
      organization_id: organizationId,
    });
  }, [step, organizationId]);
}
