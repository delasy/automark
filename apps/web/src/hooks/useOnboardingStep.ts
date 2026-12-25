"use client";

import type { OnboardingStep } from "@huglead/shared/constants";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useState } from "react";
import {
  currentOnboardingStep,
  onboardingHref,
  onboardingQueryParams,
  readOnboardingStep,
  storedStepToOpen,
  type OnboardingFacts,
} from "../lib/onboarding-steps";
import { pushHref } from "../lib/push-href";
import { useOnboardingStepSaves } from "./useSaveOnboardingStep";

interface UseOnboardingStepOptions {
  facts: OnboardingFacts;
  onFollowed: (left: OnboardingStep) => void;
  organizationId: string;
  returnPath: string | null;
}

interface UseOnboardingStep {
  goTo: (step: OnboardingStep) => void;
  isChosen: boolean;
  step: OnboardingStep;
}

interface FollowedStep {
  left: OnboardingStep | null;
  step: OnboardingStep;
}

export function useOnboardingStep({
  facts,
  onFollowed,
  organizationId,
  returnPath,
}: UseOnboardingStepOptions): UseOnboardingStep {
  const requested = readOnboardingStep(useSearchParams().get(onboardingQueryParams.STEP));
  const stored = facts.product?.onboardingStep ?? null;
  const { isSaving, savedStep } = useOnboardingStepSaves();
  const [known, setKnown] = useState(stored);
  const [chosen, setChosen] = useState<OnboardingStep | null>(null);
  const [followed, setFollowed] = useState<FollowedStep | null>(() => {
    const opened = storedStepToOpen(facts, requested);
    return opened === null ? null : { left: null, step: opened };
  });
  const step = currentOnboardingStep(facts, followed?.step ?? requested);

  if (!isSaving && stored !== known) {
    setKnown(stored);

    if (stored !== null && stored !== savedStep && currentOnboardingStep(facts, stored) !== step) {
      setChosen(null);
      setFollowed({ left: step, step: stored });
    }
  } else if (followed !== null && requested === step) {
    setFollowed(null);
  }

  const reportFollowed = useEffectEvent(onFollowed);

  useEffect(() => {
    if (followed !== null && followed.left !== null) {
      reportFollowed(followed.left);
    }
  }, [followed]);

  useEffect(() => {
    if (requested !== step) {
      const href = onboardingHref({ organizationId, returnPath, step });

      if (followed === null || followed.left === null) {
        window.history.replaceState(null, "", href);
      } else {
        pushHref(href);
      }
    }
  }, [followed, organizationId, requested, returnPath, step]);

  const goTo = useCallback(
    (next: OnboardingStep) => {
      setChosen(next);
      setFollowed(null);
      pushHref(onboardingHref({ organizationId, returnPath, step: next }));
    },
    [organizationId, returnPath],
  );

  return { goTo, isChosen: chosen === step, step };
}
