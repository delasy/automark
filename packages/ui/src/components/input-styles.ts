import { cn } from "../utils.js";

export type InputSize = "sm" | "md" | "lg";

const sizeStyles: Record<InputSize, string> = {
  lg: cn("h-10 px-3 text-sm"),
  md: cn("h-9 px-3 text-sm"),
  sm: cn("h-8 px-2.5 text-dense"),
};

export const fieldStyles = cn(
  "block w-full rounded-md bg-bg-control text-fg outline-none",
  "inset-ring inset-ring-border-strong placeholder:text-fg-subtle",
  "transition-[box-shadow,background-color,color] duration-150 ease-quick",
  "hover:inset-ring-field-hover-line",
  "focus:shadow-focus focus:inset-ring-accent",
  "disabled:cursor-not-allowed disabled:bg-bg-elevated disabled:text-fg-muted",
  "disabled:hover:inset-ring-border-strong",
  "data-invalid:inset-ring-danger data-invalid:focus:shadow-focus-danger",
  "aria-invalid:inset-ring-danger aria-invalid:focus:shadow-focus-danger",
);

export function inputStyles(size: InputSize): string {
  return cn(fieldStyles, sizeStyles[size]);
}
