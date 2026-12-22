"use client";

import type { BillingInterval } from "@automark/shared/constants";
import { useTeamPlanMutation, type TeamPlanMutationVars } from "./useTeamPlanMutation";

interface ChangeTeamBillingIntervalVars extends TeamPlanMutationVars {
  interval: BillingInterval;
}

export function useChangeTeamBillingInterval() {
  return useTeamPlanMutation<ChangeTeamBillingIntervalVars>(
    (apiClient, { interval, teamId }) =>
      apiClient.api.teams[":teamId"].subscription.interval.$patch({
        param: { teamId },
        json: { interval },
      }),
    "Failed to switch the billing cycle",
  );
}
