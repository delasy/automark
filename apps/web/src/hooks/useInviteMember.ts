"use client";

import { queryKeys } from "@automark/shared/constants";
import type { TeamInviteDto } from "@automark/shared/dtos";
import type { InviteMemberBody } from "@automark/shared/validators";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

interface InviteMemberVars {
  body: InviteMemberBody;
  teamId: string;
}

export function useInviteMember() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<TeamInviteDto, Error, InviteMemberVars>({
    mutationFn: async ({ body, teamId }) => {
      const response = await unwrapJson(
        () => apiClient.api.teams[":teamId"].invites.$post({ param: { teamId }, json: body }),
        "Failed to send invite",
      );

      return response.data;
    },
    onSettled: (_data, _error, { teamId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.teamMembers(teamId) });
    },
  });
}
