import { routes } from "@automark/shared/constants";
import type { TeamDto } from "@automark/shared/dtos";

type CachedTeam = Pick<TeamDto, "id">;

export function teamExitRoute(teams: readonly CachedTeam[] | undefined, teamId: string): string {
  if (teams === undefined) {
    return routes.dashboard;
  }

  return teams.some((team) => team.id !== teamId) ? routes.dashboard : routes.onboardingNewTeam;
}
