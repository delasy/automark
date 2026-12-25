"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { MessageStyleDto } from "@huglead/shared/dtos";
import { useQuery } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

export function useMessageStyle(organizationId: string) {
  const apiClient = useApiClient();

  return useQuery<MessageStyleDto>({
    queryKey: queryKeys.messageStyle(organizationId),
    queryFn: async () => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].messages.$get({
            param: { organizationId },
          }),
        "Failed to load the message settings",
      );

      return body.data;
    },
    staleTime: 0,
  });
}
