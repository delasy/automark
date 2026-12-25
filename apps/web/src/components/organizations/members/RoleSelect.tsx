"use client";

import type { AssignableOrganizationRole } from "@huglead/shared/dtos";
import { cn, Select, touchTarget } from "@huglead/ui";
import { ASSIGNABLE_ROLE_OPTIONS } from "../../../lib/organization-permissions";

interface RoleSelectProps {
  "aria-label"?: string;
  disabled?: boolean;
  onChange: (role: AssignableOrganizationRole) => void;
  value: AssignableOrganizationRole;
  variant?: "box" | "row";
}

const OPTIONS = ASSIGNABLE_ROLE_OPTIONS.map((option) => ({
  label: option.label,
  value: option.value,
}));

function isAssignableRole(value: string | null): value is AssignableOrganizationRole {
  return value === "admin" || value === "member";
}

export function RoleSelect({
  "aria-label": ariaLabel,
  disabled,
  onChange,
  value,
  variant = "row",
}: Readonly<RoleSelectProps>) {
  return (
    <Select
      alignItemWithTrigger={variant === "row"}
      aria-label={ariaLabel}
      className={cn(touchTarget, variant === "row" ? "md:w-29" : null)}
      disabled={disabled}
      onValueChange={(next) => {
        if (isAssignableRole(next)) {
          onChange(next);
        }
      }}
      options={OPTIONS}
      size={variant === "row" ? "sm" : "md"}
      value={value}
      variant={variant}
    />
  );
}
