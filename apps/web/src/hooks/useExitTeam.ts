"use client";

import { queryKeys } from "@automark/shared/constants";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useEffect } from "react";
import { teamExitRoute } from "../lib/team-exit-route";
import { useSession } from "./useSession";
import { cachedTeams, updateCachedTeamList } from "./useTeams";

function usePruneTeamOnUnmount(
  queryClient: QueryClient,
  userId: string | null,
  teamId: string,
  pruneOnUnmount: boolean,
): void {
  useEffect(() => {
    if (!pruneOnUnmount || userId === null) {
      return undefined;
    }

    return () => {
      updateCachedTeamList(queryClient, userId, (list) => ({
        lastTeamId: list.lastTeamId === teamId ? null : list.lastTeamId,
        teams: list.teams.filter((team) => team.id !== teamId),
      }));
      void queryClient.invalidateQueries({ queryKey: queryKeys.teams(userId) });
    };
  }, [pruneOnUnmount, queryClient, teamId, userId]);
}

interface UseExitTeamOptions {
  pruneOnUnmount: boolean;
}

export function useExitTeam(
  teamId: string,
  { pruneOnUnmount }: Readonly<UseExitTeamOptions>,
): () => void {
  const router = useRouter();
  const session = useSession();
  const queryClient = useQueryClient();
  const userId = session.data?.user.id ?? null;

  usePruneTeamOnUnmount(queryClient, userId, teamId, pruneOnUnmount);

  return useCallback(() => {
    const teams = userId === null ? undefined : cachedTeams(queryClient, userId);

    router.replace(teamExitRoute(teams, teamId));
  }, [queryClient, router, teamId, userId]);
}
