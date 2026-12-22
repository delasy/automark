"use client";

import type { ClientResponse, RpcClient, SuccessStatusCode } from "@automark/rpc";
import { queryKeys } from "@automark/shared/constants";
import type { TeamPlanDto, TeamPlanResponse } from "@automark/shared/dtos";
import { useMutation, useQueryClient, type UseMutationResult } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { invalidateTeamPlanOnCapError } from "../lib/plan-limit.util";
import { invalidateTeamsData } from "../lib/teams-cache";
import { useApiClient } from "../providers/ApiClientProvider";

export interface TeamPlanMutationVars {
  teamId: string;
}

type TeamPlanEndpointResponse =
  | ClientResponse<TeamPlanResponse, SuccessStatusCode, "json">
  | ClientResponse<unknown, number, "json">;

type TeamPlanEndpointCall<TVars extends TeamPlanMutationVars> = (
  apiClient: RpcClient,
  vars: TVars,
) => Promise<TeamPlanEndpointResponse>;

export function useTeamPlanMutation<TVars extends TeamPlanMutationVars>(
  request: TeamPlanEndpointCall<TVars>,
  errorMessage: string,
): UseMutationResult<TeamPlanDto, Error, TVars> {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<TeamPlanDto, Error, TVars>({
    mutationFn: async (vars) => {
      const body = await unwrapJson(() => request(apiClient, vars), errorMessage);
      return body.data;
    },
    onError: (err, { teamId }) => {
      invalidateTeamPlanOnCapError(queryClient, err, teamId);
    },
    onSuccess: (data, { teamId }) => {
      queryClient.setQueryData(queryKeys.teamPlan(teamId), data);
      void queryClient.invalidateQueries({ queryKey: queryKeys.teamPlan(teamId) });
      void invalidateTeamsData(queryClient, { cancelRefetch: false });
    },
  });
}
