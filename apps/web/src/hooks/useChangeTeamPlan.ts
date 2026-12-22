"use client";

import type { SelfServeTeamPlanKey } from "@automark/shared/constants";
import { useTeamPlanMutation, type TeamPlanMutationVars } from "./useTeamPlanMutation";

interface ChangeTeamPlanVars extends TeamPlanMutationVars {
  plan: SelfServeTeamPlanKey;
}

export function useChangeTeamPlan() {
  return useTeamPlanMutation<ChangeTeamPlanVars>(
    (apiClient, { plan, teamId }) =>
      apiClient.api.teams[":teamId"].subscription.plan.$patch({
        param: { teamId },
        json: { plan },
      }),
    "Failed to change plan",
  );
}
