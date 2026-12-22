"use client";

import { queryKeys } from "@automark/shared/constants";
import type { TeamInviteDto } from "@automark/shared/dtos";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

interface ResendInviteVars {
  inviteId: string;
  teamId: string;
}

export function useResendInvite() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<TeamInviteDto, Error, ResendInviteVars>({
    mutationFn: async ({ inviteId, teamId }) => {
      const response = await unwrapJson(
        () =>
          apiClient.api.teams[":teamId"].invites[":inviteId"].resend.$post({
            param: { inviteId, teamId },
          }),
        "Failed to resend invite",
      );

      return response.data;
    },
    onSettled: (_data, _error, { teamId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.teamMembers(teamId) });
    },
  });
}
