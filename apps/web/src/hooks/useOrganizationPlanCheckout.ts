"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { OrganizationPlanCheckoutResultDto } from "@huglead/shared/dtos";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { unwrapJson } from "../lib/api-response";
import { invalidateOrganizationsData } from "../lib/organizations-cache";
import { useApiClient } from "../providers/ApiClientProvider";

interface OrganizationPlanCheckoutVars {
  organizationId: string;
}

export function useOrganizationPlanCheckout() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<OrganizationPlanCheckoutResultDto, Error, OrganizationPlanCheckoutVars>({
    mutationFn: async ({ organizationId }) => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].subscription.checkout.$post({
            param: { organizationId },
          }),
        "We couldn't start the checkout.",
      );

      return body.data;
    },
    onError: (_err, { organizationId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.organizationPlan(organizationId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.billing(organizationId) });
    },
  });
}

export function useInvalidateOrganizationPlan(organizationId: string): () => void {
  const queryClient = useQueryClient();

  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.organizationPlan(organizationId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.billing(organizationId) });
    void invalidateOrganizationsData(queryClient, { cancelRefetch: false });
  }, [queryClient, organizationId]);
}
