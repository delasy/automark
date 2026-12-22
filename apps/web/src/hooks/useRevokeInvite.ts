"use client";

import { queryKeys } from "@automark/shared/constants";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

interface RevokeInviteVars {
  inviteId: string;
  teamId: string;
}

export function useRevokeInvite() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<void, Error, RevokeInviteVars>({
    mutationFn: async ({ inviteId, teamId }) => {
      await unwrapJson(
        () =>
          apiClient.api.teams[":teamId"].invites[":inviteId"].$delete({
            param: { inviteId, teamId },
          }),
        "Failed to revoke invite",
      );
    },
    onSuccess: (_data, { teamId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.teamMembers(teamId) });
    },
  });
}
