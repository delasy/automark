"use client";

import type { RpcClient } from "@huglead/rpc";
import { queryKeys } from "@huglead/shared/constants";
import type { OrganizationDto, ProductDto } from "@huglead/shared/dtos";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { getErrorMessage, unwrapJson } from "../lib/api-response";
import { onboardingHref } from "../lib/onboarding-steps";
import { pushHref } from "../lib/push-href";
import { onboardingRefusalOf, type OnboardingRefusal } from "../lib/website-issue";
import { useApiClient } from "../providers/ApiClientProvider";
import { organizationBillingQueryOptions } from "./useOrganizationBilling";
import { organizationPlanQueryOptions } from "./useOrganizationPlan";
import { updateCachedOrganizationList } from "./useOrganizations";
import { useSessionUser } from "./useSessionUser";

type StartRequest =
  | { kind: "agent" }
  | { kind: "analysis"; website: string }
  | { kind: "manual"; website?: string | null };

interface StartVars {
  organizationId: string | null;
  request: StartRequest;
}

interface StartAnswer {
  product: ProductDto | null;
  refusal: OnboardingRefusal | null;
}

interface StartOutcome extends StartAnswer {
  organizationId: string | null;
}

interface UseOnboardingStartOptions {
  organizationId: string | null;
  returnPath: string | null;
}

export interface OnboardingStart {
  analyze: (website: string) => void;
  analyzing: boolean;
  fillIn: (website?: string | null) => void;
  filledIn: boolean;
  handedOver: boolean;
  handOver: () => void;
  pending: boolean;
  refusal: OnboardingRefusal | null;
  website: string | null;
}

async function createOrganization(
  apiClient: RpcClient,
  id: string,
  request: StartRequest,
): Promise<OrganizationDto> {
  const website = request.kind === "analysis" ? request.website : null;
  const body = await unwrapJson(
    () => apiClient.api.organizations.onboarding.$post({ json: { id, website } }),
    "Failed to start the organization",
  );

  return body.data;
}

async function startProduct(
  apiClient: RpcClient,
  organizationId: string,
  request: StartRequest,
): Promise<StartAnswer> {
  const { product } = apiClient.api.organizations[":organizationId"];
  const param = { organizationId };

  if (request.kind === "agent") {
    return { product: null, refusal: null };
  }

  if (request.kind === "manual") {
    const { website } = request;
    const body = await unwrapJson(
      () => product.manual.$post({ json: { website }, param }),
      "Failed to open the company profile",
    );

    return { product: body.data, refusal: null };
  }

  const { website } = request;
  const { data } = await unwrapJson(
    () => product.analysis.$post({ json: { website }, param }),
    "Failed to analyze the website",
  );

  return data.status === "started"
    ? { product: data.product, refusal: null }
    : { product: null, refusal: data.reason };
}

export function useOnboardingStart({
  organizationId: currentId,
  returnPath,
}: UseOnboardingStartOptions): OnboardingStart {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const userId = useSessionUser()?.id ?? null;
  const [newOrganizationId] = useState(() => crypto.randomUUID());

  const { data, isPending, mutate, status, variables } = useMutation<
    StartOutcome,
    Error,
    StartVars
  >({
    mutationFn: async ({ organizationId, request }) => {
      let startedId = organizationId;

      try {
        if (startedId === null) {
          const created = await createOrganization(apiClient, newOrganizationId, request);
          startedId = created.id;

          if (userId !== null) {
            await queryClient.cancelQueries({ queryKey: queryKeys.organizations(userId) });
            updateCachedOrganizationList(queryClient, userId, (list) => ({
              ...list,
              organizations: [...list.organizations.filter(({ id }) => id !== created.id), created],
            }));
          }
        }

        return {
          organizationId: startedId,
          ...(await startProduct(apiClient, startedId, request)),
        };
      } catch (err) {
        const refusal = onboardingRefusalOf(err);

        if (refusal === null) {
          throw err;
        }

        return { organizationId: startedId, product: null, refusal };
      }
    },
    onError: (err, { organizationId }) => {
      toast.error(getErrorMessage(err, "Something went wrong. Please try again."));

      if (organizationId !== null) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.organizationProduct(organizationId),
        });
      }
    },
    onSuccess: async ({ organizationId, product, refusal }, vars) => {
      if (organizationId === null) {
        return;
      }

      const isNew = vars.organizationId === null;
      const queryKey = queryKeys.organizationProduct(organizationId);

      await queryClient.cancelQueries({ queryKey });

      if (isNew) {
        await Promise.all([
          queryClient.prefetchQuery(organizationPlanQueryOptions(apiClient, organizationId)),
          queryClient.prefetchQuery(organizationBillingQueryOptions(apiClient, organizationId)),
        ]);
      }

      if (product !== null || (isNew && refusal !== "not_ready")) {
        queryClient.setQueryData<ProductDto | null>(queryKey, product);
      } else {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
  });

  const start = useCallback(
    (request: StartRequest) => {
      mutate(
        { organizationId: currentId, request },
        {
          onSuccess: ({ organizationId, product }) => {
            if (organizationId === null) {
              return;
            }

            const isFilledIn = product !== null && request.kind === "manual";
            const step = isFilledIn ? "profile" : "website";
            const href = onboardingHref({ organizationId, returnPath, step });

            if (currentId === null) {
              window.history.replaceState(null, "", href);
            } else if (isFilledIn) {
              pushHref(href);
            }
          },
        },
      );
    },
    [currentId, mutate, returnPath],
  );

  const analyze = useCallback((website: string) => start({ kind: "analysis", website }), [start]);

  const fillIn = useCallback(
    (website?: string | null) => start({ kind: "manual", website }),
    [start],
  );

  const handOver = useCallback(() => start({ kind: "agent" }), [start]);

  const isCurrent = (data?.organizationId ?? variables?.organizationId ?? null) === currentId;
  const request = isCurrent ? variables?.request : undefined;
  const refusal = isCurrent ? (data?.refusal ?? null) : null;

  return {
    analyze,
    analyzing: isPending && request?.kind === "analysis",
    fillIn,
    filledIn: status !== "error" && request?.kind === "manual",
    handedOver: status === "success" && refusal === null && request?.kind === "agent",
    handOver,
    pending: isPending,
    refusal,
    website: request === undefined || request.kind === "agent" ? null : (request.website ?? null),
  };
}
