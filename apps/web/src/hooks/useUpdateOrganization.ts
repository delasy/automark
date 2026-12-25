"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { OrganizationDto } from "@huglead/shared/dtos";
import type { UpdateOrganizationBody } from "@huglead/shared/validators";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";
import { updateCachedOrganizationList } from "./useOrganizations";
import { useSession } from "./useSession";

interface UpdateOrganizationVars {
  organizationId: string;
  update: UpdateOrganizationBody;
}

export function useUpdateOrganization() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const session = useSession();
  const userId = session.data?.user.id ?? null;

  return useMutation<OrganizationDto, Error, UpdateOrganizationVars>({
    mutationFn: async ({ organizationId, update }) => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].$patch({
            param: { organizationId },
            json: update,
          }),
        "Failed to update organization",
      );

      return body.data;
    },
    onSuccess: (organization) => {
      if (userId === null) {
        return;
      }

      updateCachedOrganizationList(queryClient, userId, (list) => ({
        ...list,
        organizations: list.organizations.map((candidate) =>
          candidate.id === organization.id ? organization : candidate,
        ),
      }));

      void queryClient.invalidateQueries({ queryKey: queryKeys.organizations(userId) });
    },
  });
}
