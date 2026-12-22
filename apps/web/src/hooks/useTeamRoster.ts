"use client";

import { queryKeys } from "@automark/shared/constants";
import type { TeamRosterActiveDto, TeamRosterInvitedDto } from "@automark/shared/dtos";
import { useQuery } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

interface TeamRoster {
  invites: TeamRosterInvitedDto[];
  members: TeamRosterActiveDto[];
}

export function useTeamRoster(teamId: string) {
  const apiClient = useApiClient();

  return useQuery<TeamRoster>({
    queryKey: queryKeys.teamMembers(teamId),
    queryFn: async () => {
      const body = await unwrapJson(
        () => apiClient.api.teams[":teamId"].members.$get({ param: { teamId } }),
        "Failed to load team members",
      );

      return body.data;
    },
  });
}
