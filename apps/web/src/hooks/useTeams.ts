"use client";

import type { RpcClient } from "@huglead/rpc";
import { queryKeys } from "@huglead/shared/constants";
import type { TeamDto, TeamListResponse } from "@huglead/shared/dtos";
import { queryOptions, useQuery, type QueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";
import { useSessionUser } from "./useSessionUser";

export interface TeamList {
  lastTeamId: TeamListResponse["lastTeamId"];
  teams: TeamDto[];
}

type TeamListUpdate = (list: TeamList) => TeamList;

export function teamsQueryOptions(apiClient: RpcClient, userId: string) {
  return queryOptions<TeamList>({
    queryKey: queryKeys.teams(userId),
    queryFn: async () => {
      const body = await unwrapJson(() => apiClient.api.teams.$get(), "Failed to fetch teams");
      return { lastTeamId: body.lastTeamId, teams: body.data };
    },
  });
}

export function cachedTeams(queryClient: QueryClient, userId: string): TeamDto[] | undefined {
  return queryClient.getQueryData<TeamList>(queryKeys.teams(userId))?.teams;
}

export function updateCachedTeamList(
  queryClient: QueryClient,
  userId: string,
  update: TeamListUpdate,
): void {
  queryClient.setQueryData<TeamList>(queryKeys.teams(userId), (list) =>
    list === undefined ? undefined : update(list),
  );
}

function selectTeams(list: TeamList): TeamDto[] {
  return list.teams;
}

function selectLandingTeam(list: TeamList): TeamDto | null {
  return list.teams.find((team) => team.id === list.lastTeamId) ?? list.teams[0] ?? null;
}

export function useUserTeams(userId: string | null) {
  const apiClient = useApiClient();

  return useQuery({
    ...teamsQueryOptions(apiClient, userId ?? ""),
    enabled: userId !== null,
    select: selectTeams,
  });
}

export function useTeams() {
  return useUserTeams(useSessionUser()?.id ?? null);
}

export function useCanSwitchTeams(): boolean {
  return (useTeams().data?.length ?? 0) > 1;
}

export function useLandingTeam() {
  const apiClient = useApiClient();
  const userId = useSessionUser()?.id ?? null;

  return useQuery({
    ...teamsQueryOptions(apiClient, userId ?? ""),
    enabled: userId !== null,
    select: selectLandingTeam,
  });
}
