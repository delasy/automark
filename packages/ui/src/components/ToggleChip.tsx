import { CheckIcon } from "@heroicons/react/24/outline";
import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { cn, touchTarget } from "../utils.js";
import { pressMotion } from "./button-styles.js";
import { trimToCap } from "./cap-trim.js";

export interface ToggleChipProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "aria-pressed" | "children" | "className"
> {
  children: ReactNode;
  className?: string;
  pressed: boolean;
  ref?: Ref<HTMLButtonElement>;
}

export function ToggleChip({
  children,
  className,
  pressed,
  ref,
  type = "button",
  ...props
}: Readonly<ToggleChipProps>) {
  return (
    <button
      aria-pressed={pressed}
      className={cn(
        "inline-flex h-8.5 shrink-0 cursor-pointer items-center rounded-control-sm text-sm/5",
        "font-medium whitespace-nowrap pointer-coarse:h-10",
        pressMotion,
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        "disabled:cursor-not-allowed disabled:opacity-45",
        touchTarget,
        pressed
          ? "gap-1 bg-accent-wash pr-2.5 pl-2 text-accent-ink ring-[1.5px] ring-accent"
          : "bg-bg-control px-4.5 text-fg-soft ring ring-border-strong hover:text-fg hover:ring-control-line",
        className,
      )}
      ref={ref}
      type={type}
      {...props}
    >
      {pressed ? <CheckIcon className="size-3.5 shrink-0" strokeWidth={2.4} /> : null}
      {trimToCap(children)}
    </button>
  );
}
