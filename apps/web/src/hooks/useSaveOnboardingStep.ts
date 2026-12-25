"use client";

import { queryKeys, type OnboardingStep } from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

const IN_ORDER = { id: "onboarding-step" } as const;

interface SaveOnboardingStepVars {
  organizationId: string;
  step: OnboardingStep;
}

export function useSaveOnboardingStep() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<void, Error, SaveOnboardingStepVars>({
    scope: IN_ORDER,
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
    onSuccess: (_saved, { organizationId, step }) => {
      queryClient.setQueryData<ProductDto | null>(
        queryKeys.organizationProduct(organizationId),
        (product) =>
          product === null || product === undefined || product.onboardingStep === null
            ? product
            : { ...product, onboardingStep: step },
      );
    },
  });
}
