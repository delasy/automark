"use client";

import type { RpcClient } from "@huglead/rpc";
import { queryKeys, time } from "@huglead/shared/constants";
import type { OrganizationPlanDto } from "@huglead/shared/dtos";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";
import {
  ACTIVATION_POLL_MAX_MS,
  type ActivationPollPace,
} from "./useOrganizationPlanActivationPending";

interface UseOrganizationPlanOptions {
  activationPollPace?: ActivationPollPace | null;
}

const ACTIVATION_POLL_BASE_MS = 1_500;
const ACTIVATION_SLOW_POLL_MS = 30 * time.ONE_SECOND;

function getActivationPollInterval(dataUpdateCount: number): number {
  const exponent = Math.min(Math.max(dataUpdateCount - 1, 0), 3);
  return Math.min(ACTIVATION_POLL_BASE_MS * 2 ** exponent, ACTIVATION_POLL_MAX_MS);
}

export function hasLiveSubscription(plan: OrganizationPlanDto): boolean {
  return plan.status !== null && plan.status !== "canceled";
}

function awaitsActivation(plan: OrganizationPlanDto | undefined): boolean {
  return plan !== undefined && (plan.accessState === "restricted" || !hasLiveSubscription(plan));
}

export function organizationPlanQueryOptions(apiClient: RpcClient, organizationId: string) {
  return queryOptions<OrganizationPlanDto>({
    queryKey: queryKeys.organizationPlan(organizationId),
    queryFn: async () => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].subscription.$get({
            param: { organizationId },
          }),
        "Failed to load plan",
      );

      return body.data;
    },
  });
}

export function useOrganizationPlan(organizationId: string, options?: UseOrganizationPlanOptions) {
  const apiClient = useApiClient();
  const pace = options?.activationPollPace ?? null;

  return useQuery({
    ...organizationPlanQueryOptions(apiClient, organizationId),
    refetchInterval: (query) => {
      if (pace === null || !awaitsActivation(query.state.data)) {
        return false;
      }

      return pace === "slow"
        ? ACTIVATION_SLOW_POLL_MS
        : getActivationPollInterval(query.state.dataUpdateCount);
    },
  });
}
