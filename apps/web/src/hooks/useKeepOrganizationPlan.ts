"use client";

import {
  useOrganizationPlanMutation,
  type OrganizationPlanMutationVars,
} from "./useOrganizationPlanMutation";

export function useKeepOrganizationPlan() {
  return useOrganizationPlanMutation<OrganizationPlanMutationVars>(
    (apiClient, { organizationId }) =>
      apiClient.api.organizations[":organizationId"].subscription.pending.$delete({
        param: { organizationId },
      }),
    "Failed to keep the subscription",
  );
}
