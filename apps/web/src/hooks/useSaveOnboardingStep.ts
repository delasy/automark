"use client";

import { queryKeys, type OnboardingStep } from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";
import { SaveOnboardingStepBodySchema } from "@huglead/shared/validators";
import {
  useMutation,
  useMutationState,
  useQueryClient,
  type MutationState,
} from "@tanstack/react-query";
import * as z from "zod";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

export const ONE_SETUP_CHANGE_AT_A_TIME = { id: "onboarding-setup" } as const;

const SETUP_CHANGE_KEY = ["onboarding-setup"] as const;
const SAVE_STEP_KEY = [...SETUP_CHANGE_KEY, "step"] as const;
export const START_CUSTOMER_KEY = [...SETUP_CHANGE_KEY, "customer"] as const;

const StartedSchema = z.object({ status: z.literal("started") });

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
    mutationKey: SAVE_STEP_KEY,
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

function storedBy({ data, variables }: MutationState): OnboardingStep | null {
  const saved = SaveOnboardingStepBodySchema.safeParse(variables).data?.step;
  return saved ?? (StartedSchema.safeParse(data).success ? "customer" : null);
}

export function useOnboardingStepSaves(): OnboardingStepSaves {
  const saves = useMutationState({
    filters: { mutationKey: SETUP_CHANGE_KEY },
    select: ({ state }) => ({ status: state.status, step: storedBy(state) }),
  });

  return {
    isSaving: saves.some(({ status }) => status === "pending"),
    savedStep:
      saves.findLast(({ status, step }) => status === "success" && step !== null)?.step ?? null,
  };
}
