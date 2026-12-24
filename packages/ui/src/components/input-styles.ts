import { cn } from "../utils.js";

export type InputSize = "sm" | "md" | "roomy" | "lg";

const sizeStyles: Record<InputSize, string> = {
  lg: cn("h-11 px-3 text-row"),
  md: cn("h-10 px-3 text-sm max-sm:h-11 max-sm:text-row"),
  roomy: cn("h-10.5 px-3 text-row max-sm:h-11"),
  sm: cn("h-8.5 rounded-control-sm px-3 text-sm"),
};

export const fieldStyles = cn(
  "block w-full rounded-control bg-bg-control text-fg outline-none",
  "ring ring-border-strong placeholder:text-fg-subtle",
  "transition-[box-shadow,background-color,color] duration-150 ease-quick",
  "hover:ring-control-line focus:ring-2 focus:ring-accent",
  "disabled:cursor-not-allowed disabled:bg-bg-elevated disabled:text-fg-muted",
  "disabled:hover:ring-border-strong",
  "aria-invalid:ring-danger data-invalid:ring-danger",
);

export function inputStyles(size: InputSize): string {
  return cn(fieldStyles, sizeStyles[size]);
}
