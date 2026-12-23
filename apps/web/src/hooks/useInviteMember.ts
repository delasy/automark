"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { TeamInviteDto } from "@huglead/shared/dtos";
import type { InviteMemberBody } from "@huglead/shared/validators";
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
