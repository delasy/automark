import type { TeamRole } from "@huglead/shared/dtos";
import { Chip } from "@huglead/ui";
import { ROLE_LABELS } from "./team-permissions";

interface RoleBadgeProps {
  role: TeamRole;
}

export function RoleBadge({ role }: Readonly<RoleBadgeProps>) {
  return <Chip color={role === "owner" ? "accent" : "neutral"}>{ROLE_LABELS[role]}</Chip>;
}
