"use client";

import type { OnboardingStep } from "@huglead/shared/constants";
import { useMutation } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

interface SaveOnboardingStepVars {
  organizationId: string;
  step: OnboardingStep;
}

export function useSaveOnboardingStep() {
  const apiClient = useApiClient();

  return useMutation<void, Error, SaveOnboardingStepVars>({
    mutationFn: async ({ organizationId, step }) => {
      await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"]["onboarding-step"].$put({
            json: { step },
            param: { organizationId },
          }),
        "Failed to save the onboarding step",
      );
    },
  });
}
