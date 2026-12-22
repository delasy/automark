"use client";

import { queryKeys } from "@automark/shared/constants";
import type { BillingAddressDto } from "@automark/shared/dtos";
import type { UpdateBillingAddressBody } from "@automark/shared/validators";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

interface UpdateBillingAddressVars {
  teamId: string;
  update: UpdateBillingAddressBody;
}

export function useUpdateBillingAddress() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<BillingAddressDto, Error, UpdateBillingAddressVars>({
    mutationFn: async ({ teamId, update }) => {
      const body = await unwrapJson(
        () =>
          apiClient.api.teams[":teamId"].billing.address.$put({
            param: { teamId },
            json: update,
          }),
        "Failed to save billing address",
      );

      return body.data;
    },
    onSuccess: (data, { teamId }) => {
      queryClient.setQueryData(queryKeys.billing(teamId), { address: data });
    },
  });
}
