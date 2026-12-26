"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { ProfileDraftDto } from "@huglead/shared/dtos";
import type { WriteProfileDraftBody } from "@huglead/shared/validators";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

export function useProfileDraft(organizationId: string) {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<ProfileDraftDto, Error, WriteProfileDraftBody>({
    mutationFn: async (written) => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].product["profile-draft"].$post({
            json: written,
            param: { organizationId },
          }),
        "Failed to write the company profile",
      );

      return body.data;
    },
    onSuccess: async () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.organizationProduct(organizationId) }),
  });
}
