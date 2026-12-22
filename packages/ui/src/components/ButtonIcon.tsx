import NextLink from "next/link";
import {
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type ReactNode,
  type Ref,
} from "react";
import { cn, touchTarget } from "../utils.js";
import { pressMotion } from "./button-styles.js";

type ButtonIconSize = "inline" | "2xs" | "xs" | "sm" | "base" | "md" | "lg";
type ButtonIconVariant =
  | "plain"
  | "bare"
  | "elevated"
  | "accent"
  | "bordered"
  | "danger-hover"
  | "outline"
  | "overlay"
  | "row";
type ButtonIconShape = "round";

interface BaseButtonIconProps {
  active?: boolean;
  children: ReactNode;
  className?: string;
  collapsible?: boolean;
  revealed?: boolean;
  shape?: ButtonIconShape;
  size?: ButtonIconSize;
  spinning?: boolean;
  variant?: ButtonIconVariant;
}

interface ButtonIconAsButton
  extends
    BaseButtonIconProps,
    Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "className"> {
  href?: never;
  ref?: Ref<HTMLButtonElement>;
  softDisabled?: boolean;
}

interface ButtonIconAsLink
  extends
    BaseButtonIconProps,
    Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "children" | "className" | "href"> {
  href: string;
  prefetch?: boolean | null;
  ref?: Ref<HTMLAnchorElement>;
}

export type ButtonIconProps = ButtonIconAsButton | ButtonIconAsLink;

const sizeStyles: Record<ButtonIconSize, string> = {
  inline: cn("rounded-sm px-1"),
  "2xs": cn("size-5 rounded-md"),
  xs: cn("size-6 rounded-md"),
  sm: cn("size-7 rounded-md"),
  base: cn("size-8 rounded-md"),
  md: cn("size-9 rounded-md"),
  lg: cn("size-11 rounded-lg"),
};

const quietHover = cn("hover:bg-bg-hover hover:text-fg active:bg-bg-press active:text-fg");

const variantStyles: Record<ButtonIconVariant, string> = {
  accent: cn("bg-accent text-accent-fg hover:bg-accent-hover active:bg-accent-hover"),
  bare: cn("hover:text-fg active:text-fg data-popup-open:text-fg"),
  bordered: cn("inset-ring inset-ring-border-strong", quietHover),
  "danger-hover": cn(
    "hover:bg-danger-tint hover:text-danger-ink",
    "active:bg-danger-tint-hover active:text-danger-ink",
  ),
  elevated: cn(
    "bg-bg-control text-fg shadow-control ring ring-border-strong hover:bg-bg-control-hover",
  ),
  outline: cn(
    "bg-bg-control inset-ring inset-ring-border-strong",
    "hover:bg-bg-control-hover hover:text-fg active:bg-bg-control-hover active:text-fg",
  ),
  overlay: cn("rounded-full bg-fg text-bg hover:bg-fg-step active:bg-fg-step [&_svg]:size-3"),
  plain: quietHover,
  row: cn("hover:bg-bg-press hover:text-fg active:bg-bg-press active:text-fg"),
};

const activeStyles: Record<ButtonIconVariant, string> = {
  accent: "",
  bare: cn("text-fg"),
  bordered: cn("bg-bg-press text-fg"),
  "danger-hover": cn("bg-danger-tint text-danger-ink"),
  elevated: cn("text-accent-ink ring-accent-line"),
  outline: cn("bg-bg-press text-fg"),
  overlay: cn("bg-fg-step"),
  plain: cn("bg-bg-press text-fg"),
  row: cn("bg-bg-press text-fg"),
};

function revealStyles(revealed: boolean | undefined, collapsible: boolean): string {
  if (revealed === undefined) {
    return "";
  }

  return cn(
    collapsible
      ? "[transition:var(--transition-press),scale_120ms_var(--ease-quick),width_150ms_var(--ease-quick),margin_150ms_var(--ease-quick)]"
      : "[transition:var(--transition-press),scale_120ms_var(--ease-quick)]",
    "motion-reduce:transition-none",
    revealed
      ? "scale-100 opacity-100 disabled:opacity-100"
      : cn(
          "pointer-events-none scale-90 opacity-0 disabled:opacity-0 aria-disabled:opacity-0",
          collapsible ? "w-0 overflow-hidden" : "",
        ),
  );
}

export function ButtonIcon(props: Readonly<ButtonIconProps>) {
  const variant = props.variant ?? "plain";

  const classes = cn(
    "inline-flex shrink-0 cursor-pointer items-center justify-center text-fg-muted",
    pressMotion,
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
    "disabled:pointer-events-none disabled:opacity-40",
    "aria-disabled:cursor-not-allowed aria-disabled:opacity-40",
    touchTarget,
    sizeStyles[props.size ?? "sm"],
    props.shape === "round" ? "rounded-full" : "",
    variantStyles[variant],
    props.active === true ? activeStyles[variant] : "",
    props.spinning === true ? "animate-spinner" : "",
    revealStyles(props.revealed, props.collapsible === true),
    props.className,
  );

  if ("href" in props && props.href !== undefined) {
    const {
      active: _a,
      children,
      className: _cn,
      collapsible: _co,
      href,
      ref,
      revealed: _r,
      shape: _sh,
      size: _s,
      spinning: _sp,
      variant: _v,
      ...rest
    } = props;

    return (
      <NextLink className={classes} href={href} ref={ref} {...rest}>
        {children}
      </NextLink>
    );
  }

  const {
    active: _a,
    children,
    className: _cn,
    collapsible: _co,
    ref,
    revealed: _r,
    shape: _sh,
    size: _s,
    softDisabled,
    spinning: _sp,
    type,
    variant: _v,
    ...rest
  } = props;

  return (
    <button
      aria-disabled={softDisabled === true || undefined}
      className={classes}
      ref={ref}
      type={type ?? "button"}
      {...rest}
    >
      {children}
    </button>
  );
}
