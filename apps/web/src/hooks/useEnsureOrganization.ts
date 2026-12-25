"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { OrganizationDto } from "@huglead/shared/dtos";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";
import type { OrganizationList } from "./useOrganizations";
import { useSessionUser } from "./useSessionUser";

export function useEnsureOrganization() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const userId = useSessionUser()?.id ?? null;

  return useMutation<OrganizationDto>({
    mutationFn: async () => {
      const body = await unwrapJson(
        () => apiClient.api.organizations.ensure.$post(),
        "Failed to prepare your account",
      );

      return body.data;
    },
    onSuccess: (organization) => {
      if (userId === null) {
        return;
      }

      queryClient.setQueryData<OrganizationList>(queryKeys.organizations(userId), (current) => ({
        lastOrganizationId: organization.id,
        organizations: [
          organization,
          ...(current?.organizations ?? []).filter((candidate) => candidate.id !== organization.id),
        ],
      }));

      void queryClient.invalidateQueries({ queryKey: queryKeys.organizations(userId) });
    },
  });
}
