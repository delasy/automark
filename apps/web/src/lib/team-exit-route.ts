import { routes } from "@huglead/shared/constants";
import type { TeamDto } from "@huglead/shared/dtos";

type CachedTeam = Pick<TeamDto, "id">;

export function teamExitRoute(teams: readonly CachedTeam[] | undefined, teamId: string): string {
  if (teams === undefined) {
    return routes.dashboard;
  }

  return teams.some((team) => team.id !== teamId) ? routes.dashboard : routes.onboardingNewTeam;
}
