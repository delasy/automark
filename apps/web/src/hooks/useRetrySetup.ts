"use client";

import { queryKeys, time } from "@huglead/shared/constants";
import type { SetupRetryDto } from "@huglead/shared/dtos";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

const ANSWER_SHOWN_MS = 3 * time.ONE_MINUTE;

export function useRetrySetup(organizationId: string) {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  const mutation = useMutation<SetupRetryDto>({
    mutationFn: async () => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].product["setup-retry"].$post({
            param: { organizationId },
          }),
        "Failed to start setup again",
      );

      return body.data;
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.organizationProduct(organizationId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.leadLists(organizationId) });
    },
  });
  const { isSuccess, reset, submittedAt } = mutation;

  useEffect(() => {
    if (!isSuccess) {
      return;
    }

    const timer = setTimeout(reset, submittedAt + ANSWER_SHOWN_MS - Date.now());
    return () => clearTimeout(timer);
  }, [isSuccess, reset, submittedAt]);

  return mutation;
}
