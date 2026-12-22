import type { ReactNode } from "react";
import { cn } from "../utils.js";
import { trimToCap } from "./cap-trim.js";

type BadgeVariant = "accent" | "ink";

export interface BadgeProps {
  children: ReactNode;
  className?: string;
  variant?: BadgeVariant;
}

const variantStyles: Record<BadgeVariant, string> = {
  accent: cn("rounded-chip bg-accent text-accent-fg"),
  ink: cn("rounded-chip bg-fg text-bg"),
};

export function Badge({ children, className, variant = "accent" }: Readonly<BadgeProps>) {
  return (
    <span
      className={cn(
        "inline-grid h-4.5 min-w-4.5 shrink-0 place-items-center px-1.25",
        "font-mono text-label/none font-semibold tabular-nums",
        variantStyles[variant],
        className,
      )}
    >
      {trimToCap(children)}
    </span>
  );
}
