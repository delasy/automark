"use client";

import type { BillingInterval, SelfServeTeamPlanKey } from "@automark/shared/constants";
import { queryKeys } from "@automark/shared/constants";
import type { TeamPlanCheckoutResultDto } from "@automark/shared/dtos";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { unwrapJson } from "../lib/api-response";
import { invalidateTeamPlanOnCapError } from "../lib/plan-limit.util";
import { invalidateTeamsData } from "../lib/teams-cache";
import { useApiClient } from "../providers/ApiClientProvider";

export interface TeamPlanCheckoutInput {
  interval: BillingInterval;
  plan: SelfServeTeamPlanKey;
  teamId: string;
}

export function useTeamPlanCheckout() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<TeamPlanCheckoutResultDto, Error, TeamPlanCheckoutInput>({
    mutationFn: async ({ interval, plan, teamId }) => {
      const body = await unwrapJson(
        () =>
          apiClient.api.teams[":teamId"].subscription.checkout.$post({
            param: { teamId },
            json: { plan, interval },
          }),
        "Failed to start checkout",
      );

      return body.data;
    },
    onError: (err, { teamId }) => {
      invalidateTeamPlanOnCapError(queryClient, err, teamId);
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
