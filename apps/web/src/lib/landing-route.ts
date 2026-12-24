import { routes } from "@huglead/shared/constants";
import type { TeamDto } from "@huglead/shared/dtos";

type LandingTeam = Pick<TeamDto, "accessState" | "onboardingRequired" | "slug">;
type ConnectTeam = Pick<LandingTeam, "onboardingRequired" | "slug">;

export function landingRoute(team: LandingTeam | null, returnPath?: string | null): string {
  if (team === null || team.onboardingRequired) {
    return routes.onboarding;
  }

  return team.accessState === "restricted"
    ? routes.teamBilling(team.slug)
    : (returnPath ?? routes.teamConnect(team.slug));
}

export function inAppConnectRoute(team: ConnectTeam | null): string | null {
  return team === null || team.onboardingRequired ? null : routes.teamConnect(team.slug);
}
