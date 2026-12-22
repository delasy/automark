import type { TeamAccessProjection, TeamMembershipAccess, TeamWithViewerRole } from "@automark/db";
import type { TeamPlanService } from "../../src/services/team-plan.service.js";

export async function actualTeamPlanService(): Promise<TeamPlanService> {
  const planServiceModule = await import("../../src/services/team-plan.service.js");
  return new planServiceModule.TeamPlanService();
}

export function paidTeamAccess(teamId: string): TeamAccessProjection {
  return { id: teamId, subscription: { plan: "team", status: "active" } };
}

export function lapsedTeamAccess(teamId: string): TeamAccessProjection {
  return { ...paidTeamAccess(teamId), subscription: { plan: "team", status: "canceled" } };
}

export function withPaidAccess(team: TeamWithViewerRole): TeamMembershipAccess {
  return { team, access: paidTeamAccess(team.id) };
}
