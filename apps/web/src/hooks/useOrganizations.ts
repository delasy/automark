"use client";

import type { RpcClient } from "@huglead/rpc";
import { queryKeys } from "@huglead/shared/constants";
import type { OrganizationDto, OrganizationListResponse } from "@huglead/shared/dtos";
import { queryOptions, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";
import { useSessionUser } from "./useSessionUser";

export interface OrganizationList {
  lastOrganizationId: OrganizationListResponse["lastOrganizationId"];
  organizations: OrganizationDto[];
}

type OrganizationListUpdate = (list: OrganizationList) => OrganizationList;

export function organizationsQueryOptions(apiClient: RpcClient, userId: string) {
  return queryOptions<OrganizationList>({
    queryKey: queryKeys.organizations(userId),
    queryFn: async () => {
      const body = await unwrapJson(
        () => apiClient.api.organizations.$get(),
        "Failed to fetch organizations",
      );
      return { lastOrganizationId: body.lastOrganizationId, organizations: body.data };
    },
  });
}

export function cachedOrganizations(
  queryClient: QueryClient,
  userId: string,
): OrganizationDto[] | undefined {
  return queryClient.getQueryData<OrganizationList>(queryKeys.organizations(userId))?.organizations;
}

export function updateCachedOrganizationList(
  queryClient: QueryClient,
  userId: string,
  update: OrganizationListUpdate,
): void {
  queryClient.setQueryData<OrganizationList>(queryKeys.organizations(userId), (list) =>
    list === undefined ? undefined : update(list),
  );
}

export function useRefreshOrganizations(): () => void {
  const queryClient = useQueryClient();
  const userId = useSessionUser()?.id ?? null;

  return useCallback(() => {
    if (userId !== null) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.organizations(userId) });
    }
  }, [queryClient, userId]);
}

type CacheOrganizationChanges = (organizationId: string, changes: Partial<OrganizationDto>) => void;

export function useCacheOrganizationChanges(): CacheOrganizationChanges {
  const queryClient = useQueryClient();
  const userId = useSessionUser()?.id ?? null;

  return useCallback(
    (organizationId, changes) => {
      if (userId === null) {
        return;
      }

      updateCachedOrganizationList(queryClient, userId, (list) => ({
        ...list,
        organizations: list.organizations.map((organization) =>
          organization.id === organizationId ? { ...organization, ...changes } : organization,
        ),
      }));

      void queryClient.invalidateQueries({ queryKey: queryKeys.organizations(userId) });
    },
    [queryClient, userId],
  );
}

function selectOrganizations(list: OrganizationList): OrganizationDto[] {
  return list.organizations;
}

function selectLandingOrganization(list: OrganizationList): OrganizationDto | null {
  return (
    list.organizations.find((organization) => organization.id === list.lastOrganizationId) ??
    list.organizations[0] ??
    null
  );
}

export function useUserOrganizations(userId: string | null) {
  const apiClient = useApiClient();

  return useQuery({
    ...organizationsQueryOptions(apiClient, userId ?? ""),
    enabled: userId !== null,
    select: selectOrganizations,
  });
}

export function useOrganizations() {
  return useUserOrganizations(useSessionUser()?.id ?? null);
}

export function useCanSwitchOrganizations(): boolean {
  return (useOrganizations().data?.length ?? 0) > 1;
}

export function useLandingOrganization() {
  const apiClient = useApiClient();
  const userId = useSessionUser()?.id ?? null;

  return useQuery({
    ...organizationsQueryOptions(apiClient, userId ?? ""),
    enabled: userId !== null,
    select: selectLandingOrganization,
  });
}
