import type { ButtonHTMLAttributes, MouseEventHandler, ReactNode, Ref } from "react";
import { cn, touchTarget } from "../utils.js";
import { pressMotion } from "./button-styles.js";
import { trimToCap } from "./cap-trim.js";

type ChipColor = "neutral" | "accent" | "danger" | "warning";

interface BaseChipProps {
  children: ReactNode;
  className?: string;
  color?: ChipColor;
}

interface ChipAsSpan extends BaseChipProps {
  onClick?: never;
}

interface ChipAsButton
  extends
    BaseChipProps,
    Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "className" | "color" | "onClick"> {
  onClick: MouseEventHandler<HTMLButtonElement>;
  ref?: Ref<HTMLButtonElement>;
}

export type ChipProps = ChipAsSpan | ChipAsButton;

const BASE_STYLES = cn(
  "inline-flex shrink-0 items-center gap-1 rounded-chip font-mono text-xs/4 font-medium",
  "whitespace-nowrap inset-ring [&_svg]:size-3 [&_svg]:shrink-0",
);

const colorStyles: Record<ChipColor, string> = {
  neutral: cn("bg-bg-elevated text-fg-muted inset-ring-border-strong"),
  accent: cn("bg-accent-tint text-accent-ink inset-ring-accent-line"),
  danger: cn("bg-danger-tint text-danger-ink inset-ring-danger-line"),
  warning: cn("bg-warning-tint text-warning-ink inset-ring-warning-line"),
};

const hoverStyles: Record<ChipColor, string> = {
  neutral: cn("hover:bg-bg-hover hover:text-fg"),
  accent: cn("hover:bg-accent-tint-hover"),
  danger: cn("hover:bg-danger-tint-hover"),
  warning: cn("hover:bg-warning-tint-hover"),
};

export function Chip(props: Readonly<ChipProps>) {
  const color = props.color ?? "neutral";

  if (props.onClick === undefined) {
    return (
      <span className={cn(BASE_STYLES, "h-5 px-1.5", colorStyles[color], props.className)}>
        {trimToCap(props.children)}
      </span>
    );
  }

  const { children, className, color: _c, onClick, ref, type, ...rest } = props;

  return (
    <button
      className={cn(
        BASE_STYLES,
        "h-6 cursor-pointer px-2",
        pressMotion,
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        touchTarget,
        colorStyles[color],
        hoverStyles[color],
        className,
      )}
      onClick={onClick}
      ref={ref}
      type={type ?? "button"}
      {...rest}
    >
      {trimToCap(children)}
    </button>
  );
}
