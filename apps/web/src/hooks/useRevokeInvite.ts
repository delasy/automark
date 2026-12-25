"use client";

import { queryKeys } from "@huglead/shared/constants";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

interface RevokeInviteVars {
  inviteId: string;
  organizationId: string;
}

export function useRevokeInvite() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<void, Error, RevokeInviteVars>({
    mutationFn: async ({ inviteId, organizationId }) => {
      await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].invites[":inviteId"].$delete({
            param: { inviteId, organizationId },
          }),
        "Failed to revoke invite",
      );
    },
    onSuccess: (_data, { organizationId }) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.organizationMembers(organizationId),
      });
    },
  });
}
