"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { LeadPreviewStartDto, ProductDto } from "@huglead/shared/dtos";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getErrorMessage, unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

export function useStartPreview(organizationId: string) {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<LeadPreviewStartDto>({
    mutationFn: async () => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].preview.$post({
            param: { organizationId },
          }),
        "Failed to start the search",
      );

      return body.data;
    },
    onError: (err) => {
      toast.error(getErrorMessage(err, "Something went wrong. Please try again."));
    },
    onSuccess: async ({ status }) => {
      if (status === "refused") {
        return;
      }

      const productKey = queryKeys.organizationProduct(organizationId);

      await queryClient.cancelQueries({ queryKey: productKey });
      queryClient.setQueryData<ProductDto | null>(productKey, (product) =>
        product ? { ...product, preview: "started" } : product,
      );
      void queryClient.invalidateQueries({ queryKey: productKey });
      await queryClient.invalidateQueries({ queryKey: queryKeys.leadPreview(organizationId) });
    },
  });
}
