"use client";

import type { OrganizationPaymentMethodLinkDto } from "@huglead/shared/dtos";
import { useMutation } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

interface OrganizationPaymentMethodLinkVars {
  organizationId: string;
}

export function useOrganizationPaymentMethodLink() {
  const apiClient = useApiClient();

  return useMutation<OrganizationPaymentMethodLinkDto, Error, OrganizationPaymentMethodLinkVars>({
    mutationFn: async ({ organizationId }) => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].subscription["payment-method"].$post({
            param: { organizationId },
          }),
        "Failed to open the payment method",
      );

      return body.data;
    },
  });
}
