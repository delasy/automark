import { analyticsEvents, type OnboardingStep } from "@huglead/shared/constants";
import { useEffect } from "react";
import { captureAnalyticsEvent } from "../lib/analytics";
import { useAfterPageData } from "./useAfterPageData";
import { useSaveOnboardingStep } from "./useSaveOnboardingStep";

export function useOnboardingStepViewed(step: OnboardingStep, organizationId: string): void {
  const isAfterPageData = useAfterPageData();
  const { mutate: saveStep } = useSaveOnboardingStep();

  useEffect(() => {
    captureAnalyticsEvent(analyticsEvents.onboardingStepViewed, {
      step,
      organization_id: organizationId,
    });
  }, [step, organizationId]);

  useEffect(() => {
    if (isAfterPageData) {
      saveStep({ organizationId, step });
    }
  }, [isAfterPageData, organizationId, saveStep, step]);
}
