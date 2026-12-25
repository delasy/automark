"use client";

import type { ClientResponse, RpcClient, SuccessStatusCode } from "@huglead/rpc";
import { queryKeys } from "@huglead/shared/constants";
import type { OrganizationPlanDto, OrganizationPlanResponse } from "@huglead/shared/dtos";
import { useMutation, useQueryClient, type UseMutationResult } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { invalidateOrganizationsData } from "../lib/organizations-cache";
import { useApiClient } from "../providers/ApiClientProvider";

export interface OrganizationPlanMutationVars {
  organizationId: string;
}

type OrganizationPlanEndpointResponse =
  | ClientResponse<OrganizationPlanResponse, SuccessStatusCode, "json">
  | ClientResponse<unknown, number, "json">;

type OrganizationPlanEndpointCall<TVars extends OrganizationPlanMutationVars> = (
  apiClient: RpcClient,
  vars: TVars,
) => Promise<OrganizationPlanEndpointResponse>;

export function useOrganizationPlanMutation<TVars extends OrganizationPlanMutationVars>(
  request: OrganizationPlanEndpointCall<TVars>,
  errorMessage: string,
): UseMutationResult<OrganizationPlanDto, Error, TVars> {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<OrganizationPlanDto, Error, TVars>({
    mutationFn: async (vars) => {
      const body = await unwrapJson(() => request(apiClient, vars), errorMessage);
      return body.data;
    },
    onError: (_err, { organizationId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.organizationPlan(organizationId) });
    },
    onSuccess: (data, { organizationId }) => {
      queryClient.setQueryData(queryKeys.organizationPlan(organizationId), data);
      void queryClient.invalidateQueries({ queryKey: queryKeys.organizationPlan(organizationId) });
      void invalidateOrganizationsData(queryClient, { cancelRefetch: false });
    },
  });
}
