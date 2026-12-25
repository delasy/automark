"use client";

import { queryKeys, type OnboardingStep } from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";
import { SaveOnboardingStepBodySchema } from "@huglead/shared/validators";
import { useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

export const ONE_SETUP_CHANGE_AT_A_TIME = { id: "onboarding-setup" } as const;

const MUTATION_KEY = ["save-onboarding-step"] as const;

interface SaveOnboardingStepVars {
  organizationId: string;
  step: OnboardingStep;
}

interface OnboardingStepSaves {
  isSaving: boolean;
  savedStep: OnboardingStep | null;
}

export function useSaveOnboardingStep() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<void, Error, SaveOnboardingStepVars>({
    mutationKey: MUTATION_KEY,
    scope: ONE_SETUP_CHANGE_AT_A_TIME,
    mutationFn: async ({ organizationId, step }) => {
      const product = queryClient.getQueryData<ProductDto | null>(
        queryKeys.organizationProduct(organizationId),
      );

      await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"]["onboarding-step"].$put({
            json: { seen: product?.onboardingStep ?? undefined, step },
            param: { organizationId },
          }),
        "Failed to save the onboarding step",
      );
    },
    onError: (_err, { organizationId }) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.organizationProduct(organizationId),
      });
    },
    onSuccess: async (_saved, { organizationId, step }) => {
      const queryKey = queryKeys.organizationProduct(organizationId);

      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<ProductDto | null>(queryKey, (product) =>
        product === null || product === undefined || product.onboardingStep === null
          ? product
          : { ...product, onboardingStep: step },
      );
    },
  });
}

export function useOnboardingStepSaves(): OnboardingStepSaves {
  const saves = useMutationState({
    filters: { mutationKey: MUTATION_KEY },
    select: ({ state: { status, variables } }) => ({
      status,
      step: SaveOnboardingStepBodySchema.safeParse(variables).data?.step ?? null,
    }),
  });

  return {
    isSaving: saves.some(({ status }) => status === "pending"),
    savedStep: saves.findLast(({ status }) => status === "success")?.step ?? null,
  };
}
