"use client";

import type { OnboardingStep } from "@huglead/shared/constants";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect } from "react";
import {
  currentOnboardingStep,
  onboardingHref,
  onboardingQueryParams,
  readOnboardingStep,
  type OnboardingFacts,
} from "../lib/onboarding-steps";

interface UseOnboardingStepOptions {
  facts: OnboardingFacts;
  organizationId: string;
  returnPath: string | null;
}

interface UseOnboardingStep {
  goTo: (step: OnboardingStep) => void;
  step: OnboardingStep;
}

export function useOnboardingStep({
  facts,
  organizationId,
  returnPath,
}: UseOnboardingStepOptions): UseOnboardingStep {
  const requested = readOnboardingStep(useSearchParams().get(onboardingQueryParams.STEP));
  const step = currentOnboardingStep(facts, requested);

  useEffect(() => {
    if (requested !== step) {
      window.history.replaceState(null, "", onboardingHref({ organizationId, returnPath, step }));
    }
  }, [organizationId, requested, returnPath, step]);

  const goTo = useCallback(
    (next: OnboardingStep) => {
      window.history.pushState(
        null,
        "",
        onboardingHref({ organizationId, returnPath, step: next }),
      );
    },
    [organizationId, returnPath],
  );

  return { goTo, step };
}
