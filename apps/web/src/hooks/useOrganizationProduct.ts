"use client";

import { queryKeys, time } from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";
import { useQuery } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

const ANALYSIS_POLL_MS = 2 * time.ONE_SECOND;

export function useOrganizationProduct(organizationId: string) {
  const apiClient = useApiClient();

  return useQuery<ProductDto | null>({
    queryKey: queryKeys.organizationProduct(organizationId),
    queryFn: async () => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].product.$get({
            param: { organizationId },
          }),
        "Failed to load the company profile",
      );

      return body.data;
    },
    refetchInterval: ({ state }) => (state.data?.status === "building" ? ANALYSIS_POLL_MS : false),
  });
}
