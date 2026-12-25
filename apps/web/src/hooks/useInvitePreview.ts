"use client";

import { httpStatus, queryKeys } from "@huglead/shared/constants";
import type { OrganizationInvitePreviewDto } from "@huglead/shared/dtos";
import { useQuery } from "@tanstack/react-query";
import { ApiError, unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

export function useInvitePreview(token: string) {
  const apiClient = useApiClient();

  return useQuery<OrganizationInvitePreviewDto>({
    queryKey: queryKeys.invitePreview(token),
    retry: (failureCount, error) => {
      if (error instanceof ApiError && error.status === httpStatus.NOT_FOUND) {
        return false;
      }

      return failureCount < 2;
    },
    queryFn: async () => {
      const body = await unwrapJson(
        () => apiClient.api.invites[":token"].$get({ param: { token } }),
        "Couldn't load the invite. Try again.",
      );

      return body.data;
    },
  });
}
