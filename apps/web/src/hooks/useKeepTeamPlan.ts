"use client";

import { useTeamPlanMutation, type TeamPlanMutationVars } from "./useTeamPlanMutation";

export function useKeepTeamPlan() {
  return useTeamPlanMutation<TeamPlanMutationVars>(
    (apiClient, { teamId }) =>
      apiClient.api.teams[":teamId"].subscription.pending.$delete({ param: { teamId } }),
    "Failed to keep the subscription",
  );
}
