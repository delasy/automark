import type { ButtonHTMLAttributes, MouseEventHandler, ReactNode, Ref } from "react";
import { cn, touchTarget } from "../utils.js";
import { pressMotion } from "./button-styles.js";
import { trimToCap } from "./cap-trim.js";

type ChipColor = "neutral" | "accent" | "danger" | "inverse" | "success" | "warning";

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
  "inline-flex shrink-0 items-center gap-1 rounded-chip px-2 text-chip/4.5 font-medium",
  "whitespace-nowrap [&_svg]:size-3.5 [&_svg]:shrink-0",
);

const colorStyles: Record<ChipColor, string> = {
  neutral: cn("bg-bg-chip text-fg-soft"),
  accent: cn("bg-accent-tint text-accent-ink"),
  danger: cn("bg-danger-tint text-danger-ink"),
  inverse: cn("bg-accent-shade text-accent-fg"),
  success: cn("bg-success-tint text-success-ink"),
  warning: cn("bg-warning-tint text-warning-ink"),
};

export function Chip(props: Readonly<ChipProps>) {
  const color = props.color ?? "neutral";

  if (props.onClick === undefined) {
    return (
      <span className={cn(BASE_STYLES, "h-5.5", colorStyles[color], props.className)}>
        {trimToCap(props.children)}
      </span>
    );
  }

  const { children, className, color: _c, onClick, ref, type, ...rest } = props;

  return (
    <button
      className={cn(
        BASE_STYLES,
        "h-6 cursor-pointer hover:brightness-97",
        pressMotion,
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        touchTarget,
        colorStyles[color],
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
