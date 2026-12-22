"use client";

import { httpStatus, queryKeys } from "@automark/shared/constants";
import type { TeamInvitePreviewDto } from "@automark/shared/dtos";
import { useQuery } from "@tanstack/react-query";
import { ApiError, unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

export function useInvitePreview(token: string) {
  const apiClient = useApiClient();

  return useQuery<TeamInvitePreviewDto>({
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
        "Failed to load invite",
      );

      return body.data;
    },
  });
}
