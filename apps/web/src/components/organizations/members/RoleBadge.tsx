import type { OrganizationRole } from "@huglead/shared/dtos";
import { Chip } from "@huglead/ui";
import { ROLE_LABELS } from "../../../lib/organization-permissions";

interface RoleBadgeProps {
  role: OrganizationRole;
}

export function RoleBadge({ role }: Readonly<RoleBadgeProps>) {
  return <Chip color={role === "owner" ? "accent" : "neutral"}>{ROLE_LABELS[role]}</Chip>;
}
