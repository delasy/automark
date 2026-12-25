"use client";

import { useMutation } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";
import { useCacheOrganizationChanges } from "./useOrganizations";

export function useRemoveOrganizationLogo(organizationId: string) {
  const apiClient = useApiClient();
  const cacheChanges = useCacheOrganizationChanges();

  return useMutation<void, Error, void>({
    mutationFn: async () => {
      await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].logo.$delete({
            param: { organizationId },
          }),
        "Couldn't remove the logo",
      );
    },
    onSuccess: () => cacheChanges(organizationId, { logoUrl: null }),
  });
}
