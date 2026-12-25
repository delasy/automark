"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { OrganizationInviteDto } from "@huglead/shared/dtos";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

interface ResendInviteVars {
  inviteId: string;
  organizationId: string;
}

export function useResendInvite() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<OrganizationInviteDto, Error, ResendInviteVars>({
    mutationFn: async ({ inviteId, organizationId }) => {
      const response = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].invites[":inviteId"].resend.$post({
            param: { inviteId, organizationId },
          }),
        "Failed to resend invite",
      );

      return response.data;
    },
    onSettled: (_data, _error, { organizationId }) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.organizationMembers(organizationId),
      });
    },
  });
}
