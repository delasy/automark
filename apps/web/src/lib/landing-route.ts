import { routes } from "@huglead/shared/constants";
import type { TeamDto } from "@huglead/shared/dtos";

type LandingTeam = Pick<TeamDto, "accessState" | "onboardingRequired" | "slug">;

export function landingRoute(
  team: LandingTeam | null,
  returnPath: string = routes.connect,
): string {
  if (team === null || team.onboardingRequired) {
    return routes.onboarding;
  }

  return team.accessState === "restricted" ? routes.teamBilling(team.slug) : returnPath;
}
