import type { AssignableOrganizationRole, OrganizationRole } from "@huglead/shared/dtos";

export function canManageOrganization(role: OrganizationRole): boolean {
  return role === "owner" || role === "admin";
}

export const ROLE_LABELS: Readonly<Record<OrganizationRole, string>> = {
  admin: "Admin",
  member: "Member",
  owner: "Owner",
};

export const ASSIGNABLE_ROLE_OPTIONS: ReadonlyArray<{
  label: string;
  value: AssignableOrganizationRole;
}> = [
  { label: "Member", value: "member" },
  { label: "Admin", value: "admin" },
];
