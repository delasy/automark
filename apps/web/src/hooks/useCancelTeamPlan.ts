"use client";

import { useTeamPlanMutation, type TeamPlanMutationVars } from "./useTeamPlanMutation";

export function useCancelTeamPlan() {
  return useTeamPlanMutation<TeamPlanMutationVars>(
    (apiClient, { teamId }) =>
      apiClient.api.teams[":teamId"].subscription.$delete({ param: { teamId } }),
    "Failed to cancel the subscription",
  );
}
