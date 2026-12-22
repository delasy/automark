"use client";

import type { AssignableTeamRole } from "@automark/shared/dtos";
import { cn, Select, touchTarget } from "@automark/ui";
import { ASSIGNABLE_ROLE_OPTIONS } from "./team-permissions";

interface RoleSelectProps {
  "aria-label"?: string;
  disabled?: boolean;
  onChange: (role: AssignableTeamRole) => void;
  value: AssignableTeamRole;
}

const OPTIONS = ASSIGNABLE_ROLE_OPTIONS.map((option) => ({
  label: option.label,
  value: option.value,
}));

function isAssignableRole(value: string | null): value is AssignableTeamRole {
  return value === "admin" || value === "member";
}

export function RoleSelect({
  "aria-label": ariaLabel,
  disabled,
  onChange,
  value,
}: Readonly<RoleSelectProps>) {
  return (
    <Select
      alignItemWithTrigger
      aria-label={ariaLabel}
      className={cn(touchTarget, "w-full sm:w-30")}
      disabled={disabled}
      onValueChange={(next) => {
        if (isAssignableRole(next)) {
          onChange(next);
        }
      }}
      options={OPTIONS}
      size="sm"
      value={value}
    />
  );
}
