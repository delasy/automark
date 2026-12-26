"use client";

import { queryKeys, time } from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";
import { useQuery } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

const BUILD_POLL_MS = 2 * time.ONE_SECOND;
const DELAYED_POLL_MS = 15 * time.ONE_SECOND;
const FOLLOW_POLL_MS = 5 * time.ONE_SECOND;

interface UseOrganizationProductOptions {
  enabled?: boolean;
  followsChanges?: boolean;
}

export function useOrganizationProduct(
  organizationId: string,
  { enabled = true, followsChanges = false }: UseOrganizationProductOptions = {},
) {
  const apiClient = useApiClient();
  const idlePollMs = followsChanges ? FOLLOW_POLL_MS : false;

  return useQuery<ProductDto | null>({
    enabled,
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
    refetchInterval: ({ state: { data } }) => {
      if (data?.status !== "building") {
        return idlePollMs;
      }

      return data.isSetupDelayed ? DELAYED_POLL_MS : BUILD_POLL_MS;
    },
    refetchOnWindowFocus: followsChanges ? "always" : false,
  });
}
