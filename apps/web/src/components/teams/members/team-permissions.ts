import type { AssignableTeamRole, TeamRole } from "@automark/shared/dtos";

export function canManageTeam(role: TeamRole): boolean {
  return role === "owner" || role === "admin";
}

export const ROLE_LABELS: Readonly<Record<TeamRole, string>> = {
  admin: "Admin",
  member: "Member",
  owner: "Owner",
};

export const ASSIGNABLE_ROLE_OPTIONS: ReadonlyArray<{ label: string; value: AssignableTeamRole }> =
  [
    { label: "Member", value: "member" },
    { label: "Admin", value: "admin" },
  ];
