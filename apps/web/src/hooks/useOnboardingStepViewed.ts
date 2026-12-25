import { analyticsEvents, type OnboardingStep } from "@huglead/shared/constants";
import { useEffect } from "react";
import { captureAnalyticsEvent } from "../lib/analytics";
import { useAfterPageData } from "./useAfterPageData";
import { useSaveOnboardingStep } from "./useSaveOnboardingStep";

interface UseOnboardingStepViewedOptions {
  isLeaving?: boolean;
}

export function useOnboardingStepViewed(
  step: OnboardingStep,
  organizationId: string | null,
  { isLeaving = false }: UseOnboardingStepViewedOptions = {},
): void {
  const isAfterPageData = useAfterPageData();
  const { mutate: saveStep } = useSaveOnboardingStep();

  useEffect(() => {
    captureAnalyticsEvent(analyticsEvents.onboardingStepViewed, {
      step,
      ...(organizationId === null ? {} : { organization_id: organizationId }),
    });
  }, [step, organizationId]);

  useEffect(() => {
    if (isAfterPageData && organizationId !== null && !isLeaving) {
      saveStep({ organizationId, step });
    }
  }, [isAfterPageData, isLeaving, organizationId, saveStep, step]);
}
