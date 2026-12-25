"use client";

import type { OrganizationDto } from "@huglead/shared/dtos";
import type { UpdateOrganizationBody } from "@huglead/shared/validators";
import { useMutation } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";
import { useCacheOrganizationChanges } from "./useOrganizations";

interface UpdateOrganizationVars {
  organizationId: string;
  update: UpdateOrganizationBody;
}

export function useUpdateOrganization() {
  const apiClient = useApiClient();
  const cacheChanges = useCacheOrganizationChanges();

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
    onSuccess: (organization) => cacheChanges(organization.id, organization),
  });
}
