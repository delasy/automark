"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { MessageStyleDto } from "@huglead/shared/dtos";
import type { SaveMessageStyleBody } from "@huglead/shared/validators";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

export function useSaveMessageStyle(organizationId: string) {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<MessageStyleDto, Error, SaveMessageStyleBody>({
    mutationFn: async (style) => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].messages.$put({
            json: style,
            param: { organizationId },
          }),
        "Failed to save the message settings",
      );

      return body.data;
    },
    onSuccess: async (saved) => {
      const queryKey = queryKeys.messageStyle(organizationId);

      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<MessageStyleDto>(queryKey, saved);
      queryClient.removeQueries({ queryKey: queryKeys.leadDetails(organizationId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.leadLists(organizationId) });
    },
    scope: { id: `message-style:${organizationId}` },
  });
}
