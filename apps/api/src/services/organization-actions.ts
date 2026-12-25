import type { OrganizationRole } from "@huglead/db";

const leastRoles = {
  changeMessages: "admin",
  changeProduct: "admin",
  decideLeads: "member",
  readBilling: "admin",
  readLeads: "member",
  readMessages: "member",
  readProduct: "member",
} as const satisfies Record<string, OrganizationRole>;

const ranks: Readonly<Record<OrganizationRole, number>> = { member: 0, admin: 1, owner: 2 };

export type OrganizationAction = keyof typeof leastRoles;

export function leastRoleFor(action: OrganizationAction): OrganizationRole {
  return leastRoles[action];
}

export function mayDo(action: OrganizationAction, role: OrganizationRole): boolean {
  return ranks[role] >= ranks[leastRoles[action]];
}
