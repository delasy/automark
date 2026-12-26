"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";
import type { UpdateProductBody } from "@huglead/shared/validators";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";
import { useSessionUser } from "./useSessionUser";

interface UpdateProductVars {
  changes: UpdateProductBody;
  organizationId: string;
}

export function useUpdateProduct() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const userId = useSessionUser()?.id ?? null;

  return useMutation<ProductDto, Error, UpdateProductVars>({
    mutationFn: async ({ changes, organizationId }) => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].product.$patch({
            json: changes,
            param: { organizationId },
          }),
        "Couldn't save your changes. Please try again.",
      );

      return body.data;
    },
    onSuccess: async (product, { changes, organizationId }) => {
      const queryKey = queryKeys.organizationProduct(organizationId);

      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<ProductDto | null>(queryKey, product);

      if (changes.name !== undefined && userId !== null) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.organizations(userId) });
      }
    },
    // One line for all organizations: which one it is comes only with the request.
    scope: { id: "product" },
  });
}
