"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { ProductAnalysisDto, ProductDto } from "@huglead/shared/dtos";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";
import { ONE_SETUP_CHANGE_AT_A_TIME, START_CUSTOMER_KEY } from "./useSaveOnboardingStep";

export function useStartCustomer(organizationId: string) {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<ProductAnalysisDto>({
    mutationKey: START_CUSTOMER_KEY,
    scope: ONE_SETUP_CHANGE_AT_A_TIME,
    mutationFn: async () => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].product.customer.$post({
            param: { organizationId },
          }),
        "Failed to work out the ideal customer",
      );

      return body.data;
    },
    onSuccess: async (answer) => {
      const queryKey = queryKeys.organizationProduct(organizationId);

      await queryClient.cancelQueries({ queryKey });

      if (answer.status === "started") {
        queryClient.setQueryData<ProductDto | null>(queryKey, answer.product);
      } else {
        await queryClient.invalidateQueries({ queryKey });
      }
    },
  });
}

export function useStopCustomer(organizationId: string) {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<ProductDto>({
    scope: ONE_SETUP_CHANGE_AT_A_TIME,
    mutationFn: async () => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].product.manual.$post({
            json: {},
            param: { organizationId },
          }),
        "Failed to stop working out the ideal customer",
      );

      return body.data;
    },
    onSuccess: async (product) => {
      const queryKey = queryKeys.organizationProduct(organizationId);

      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<ProductDto | null>(queryKey, product);
    },
  });
}
