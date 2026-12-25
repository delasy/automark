"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { ChangeMemberRoleBody } from "@huglead/shared/validators";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

interface ChangeMemberRoleVars {
  body: ChangeMemberRoleBody;
  organizationId: string;
  userId: string;
}

export function useChangeMemberRole() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<void, Error, ChangeMemberRoleVars>({
    mutationFn: async ({ body, organizationId, userId }) => {
      await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].members[":userId"].$patch({
            param: { organizationId, userId },
            json: body,
          }),
        "Failed to update member role",
      );
    },
    onSuccess: (_data, { organizationId }) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.organizationMembers(organizationId),
      });
    },
  });
}
