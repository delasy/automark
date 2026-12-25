"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { OrganizationDto } from "@huglead/shared/dtos";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";
import { cachedOrganizations, updateCachedOrganizationList } from "./useOrganizations";
import { useSession } from "./useSession";

export function useMarkOrganizationSeen() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const session = useSession();
  const userId = session.data?.user.id ?? null;

  return useMutation<void, Error, { organizationId: string }>({
    mutationFn: async ({ organizationId }) => {
      await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].seen.$post({ param: { organizationId } }),
        "Failed to record active organization",
      );
    },
    onMutate: ({ organizationId }) => {
      if (userId === null) {
        return;
      }

      const organization = cachedOrganizations(queryClient, userId)?.find(
        (candidate) => candidate.id === organizationId,
      );

      if (organization !== undefined) {
        updateCachedOrganizationList(queryClient, userId, (list) => ({
          ...list,
          lastOrganizationId: organization.id,
        }));
        queryClient.setQueryData<OrganizationDto | null>(
          queryKeys.organizationLast(userId),
          organization,
        );
      }
    },
    onError: () => {
      if (userId !== null) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.organizations(userId) });
      }
    },
  });
}
