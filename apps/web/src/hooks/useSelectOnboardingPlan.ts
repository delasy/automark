"use client";

import type { BillingInterval, SelfServeTeamPlanKey } from "@automark/shared/constants";
import { queryKeys } from "@automark/shared/constants";
import type { TeamPlanDto } from "@automark/shared/dtos";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

export interface SelectOnboardingPlanInput {
  interval: BillingInterval;
  plan: SelfServeTeamPlanKey;
  teamId: string;
}

export function useSelectOnboardingPlan() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<TeamPlanDto, Error, SelectOnboardingPlanInput>({
    mutationFn: async ({ interval, plan, teamId }) => {
      const body = await unwrapJson(
        () =>
          apiClient.api.teams[":teamId"].subscription["onboarding-plan"].$put({
            param: { teamId },
            json: { plan, interval },
          }),
        "Failed to save the selected plan",
      );

      return body.data;
    },
    onSuccess: (data, { teamId }) => {
      queryClient.setQueryData(queryKeys.teamPlan(teamId), data);
    },
  });
}
