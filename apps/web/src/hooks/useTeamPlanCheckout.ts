"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { TeamPlanCheckoutResultDto } from "@huglead/shared/dtos";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { unwrapJson } from "../lib/api-response";
import { invalidateTeamsData } from "../lib/teams-cache";
import { useApiClient } from "../providers/ApiClientProvider";

interface TeamPlanCheckoutVars {
  teamId: string;
}

export function useTeamPlanCheckout() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<TeamPlanCheckoutResultDto, Error, TeamPlanCheckoutVars>({
    mutationFn: async ({ teamId }) => {
      const body = await unwrapJson(
        () => apiClient.api.teams[":teamId"].subscription.checkout.$post({ param: { teamId } }),
        "We couldn't start the checkout.",
      );

      return body.data;
    },
    onError: (_err, { teamId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.teamPlan(teamId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.billing(teamId) });
    },
  });
}

export function useInvalidateTeamPlan(teamId: string): () => void {
  const queryClient = useQueryClient();

  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.teamPlan(teamId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.billing(teamId) });
    void invalidateTeamsData(queryClient, { cancelRefetch: false });
  }, [queryClient, teamId]);
}
