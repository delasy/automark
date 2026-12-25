"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { BillingAddressDto } from "@huglead/shared/dtos";
import type { UpdateBillingAddressBody } from "@huglead/shared/validators";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

interface UpdateBillingAddressVars {
  organizationId: string;
  update: UpdateBillingAddressBody;
}

export function useUpdateBillingAddress() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<BillingAddressDto, Error, UpdateBillingAddressVars>({
    mutationFn: async ({ organizationId, update }) => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].billing.address.$put({
            param: { organizationId },
            json: update,
          }),
        "Failed to save billing address",
      );

      return body.data;
    },
    onSuccess: (data, { organizationId }) => {
      queryClient.setQueryData(queryKeys.billing(organizationId), { address: data });
    },
  });
}
