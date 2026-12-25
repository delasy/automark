"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { OrganizationInviteDto } from "@huglead/shared/dtos";
import type { InviteMemberBody } from "@huglead/shared/validators";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

interface InviteMemberVars {
  body: InviteMemberBody;
  organizationId: string;
}

export function useInviteMember() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<OrganizationInviteDto, Error, InviteMemberVars>({
    mutationFn: async ({ body, organizationId }) => {
      const response = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].invites.$post({
            param: { organizationId },
            json: body,
          }),
        "Failed to send invite",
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
