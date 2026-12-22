"use client";

import { ActionHint, Button, Chip } from "@automark/ui";
import type { ReactNode } from "react";

interface PlanActionButtonProps {
  badge?: string;
  children: ReactNode;
  disabled: boolean;
  hint: string;
  onAction: () => void;
  primary?: boolean;
}

export function PlanActionButton({
  badge,
  children,
  disabled,
  hint,
  onAction,
  primary = false,
}: Readonly<PlanActionButtonProps>) {
  return (
    <ActionHint className="shrink-0" hint={hint}>
      <Button
        color={primary ? "primary" : "neutral"}
        disabled={disabled}
        onClick={onAction}
        size="sm"
        variant={primary ? "solid" : "outline"}
      >
        {children}
        {badge === undefined ? null : (
          <Chip className="h-4" color="accent">
            {badge}
          </Chip>
        )}
      </Button>
    </ActionHint>
  );
}
