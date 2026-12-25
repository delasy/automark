"use client";

import {
  useOrganizationPlanMutation,
  type OrganizationPlanMutationVars,
} from "./useOrganizationPlanMutation";

export function useCancelOrganizationPlan() {
  return useOrganizationPlanMutation<OrganizationPlanMutationVars>(
    (apiClient, { organizationId }) =>
      apiClient.api.organizations[":organizationId"].subscription.$delete({
        param: { organizationId },
      }),
    "Failed to cancel the subscription",
  );
}
