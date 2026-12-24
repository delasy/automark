"use client";

import { ActionHint, Button, Chip } from "@huglead/ui";
import type { ReactNode } from "react";

interface PlanActionButtonProps {
  badge?: string;
  children: ReactNode;
  disabled: boolean;
  hint: string;
  onAction: () => void;
  primary?: boolean;
  size?: "md" | "strip";
}

export function PlanActionButton({
  badge,
  children,
  disabled,
  hint,
  onAction,
  primary = false,
  size = "md",
}: Readonly<PlanActionButtonProps>) {
  return (
    <ActionHint className="sm:shrink-0" hint={hint}>
      <Button
        className="max-sm:w-full"
        color={primary ? "primary" : "neutral"}
        disabled={disabled}
        onClick={onAction}
        size={size}
        variant={primary ? "solid" : "outline"}
      >
        {children}
        {badge === undefined ? null : (
          <Chip className="-mr-1.5" color="accent">
            {badge}
          </Chip>
        )}
      </Button>
    </ActionHint>
  );
}
