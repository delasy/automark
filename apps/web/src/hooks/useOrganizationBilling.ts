"use client";

import type { RpcClient } from "@huglead/rpc";
import { queryKeys } from "@huglead/shared/constants";
import type { BillingDto } from "@huglead/shared/dtos";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

export function organizationBillingQueryOptions(apiClient: RpcClient, organizationId: string) {
  return queryOptions<BillingDto>({
    queryKey: queryKeys.billing(organizationId),
    queryFn: async () => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].billing.$get({
            param: { organizationId },
          }),
        "Failed to load billing",
      );

      return body.data;
    },
  });
}

export function useOrganizationBilling(organizationId: string, options?: { enabled?: boolean }) {
  const apiClient = useApiClient();

  return useQuery({
    ...organizationBillingQueryOptions(apiClient, organizationId),
    enabled: options?.enabled,
  });
}
