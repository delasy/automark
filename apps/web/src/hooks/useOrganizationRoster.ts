"use client";

import { queryKeys } from "@huglead/shared/constants";
import type {
  OrganizationRosterActiveDto,
  OrganizationRosterInvitedDto,
} from "@huglead/shared/dtos";
import { useQuery } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

interface OrganizationRoster {
  invites: OrganizationRosterInvitedDto[];
  members: OrganizationRosterActiveDto[];
}

export function useOrganizationRoster(organizationId: string) {
  const apiClient = useApiClient();

  return useQuery<OrganizationRoster>({
    queryKey: queryKeys.organizationMembers(organizationId),
    queryFn: async () => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].members.$get({
            param: { organizationId },
          }),
        "Failed to load organization members",
      );

      return body.data;
    },
  });
}
