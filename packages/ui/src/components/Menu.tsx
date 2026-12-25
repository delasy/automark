"use client";

import NextLink from "next/link";
import {
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactNode,
  type Ref,
  useState,
} from "react";
import { prefersReducedMotion } from "../motion.js";
import { cn } from "../utils.js";

type MenuItemTone = "default" | "muted" | "danger";
type MenuVariant = "default" | "marketing";

interface BaseMenuItemProps {
  children: ReactNode;
  className?: string;
  selected?: boolean;
  tone?: MenuItemTone;
  variant?: MenuVariant;
}

interface MenuItemAsButton
  extends
    BaseMenuItemProps,
    Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "className"> {
  href?: never;
  ref?: Ref<HTMLButtonElement>;
}

interface MenuItemAsLink
  extends
    BaseMenuItemProps,
    Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "children" | "className" | "href"> {
  href: string;
  ref?: Ref<HTMLAnchorElement>;
}

export type MenuItemProps = MenuItemAsButton | MenuItemAsLink;

export type MenuPanelSide = "bottom" | "top";

export interface MenuPanelProps extends Omit<HTMLAttributes<HTMLDivElement>, "className"> {
  className?: string;
  open: boolean;
  ref?: Ref<HTMLDivElement>;
  side?: MenuPanelSide;
  variant?: MenuVariant;
}

const toneStyles: Record<MenuItemTone, string> = {
  danger: cn("text-danger hover:bg-danger-note focus-visible:bg-danger-note"),
  default: cn(
    "text-fg hover:bg-bg-popover-hover focus-visible:bg-bg-popover-hover",
    "[&>[data-slot=icon]]:text-sidebar-icon",
  ),
  muted: cn(
    "text-fg-muted hover:bg-bg-popover-hover hover:text-fg",
    "focus-visible:bg-bg-popover-hover focus-visible:text-fg",
  ),
};

const sideStyles: Record<MenuPanelSide, string> = {
  bottom: cn("origin-top"),
  top: cn("origin-bottom [--popover-from:4px]"),
};

const itemVariantStyles: Record<MenuVariant, string> = {
  default: "",
  marketing: cn(
    "min-h-12 gap-3 rounded-landing-control px-3 py-0 text-base/6 font-medium tracking-normal",
    "hover:bg-landing-tint focus:bg-landing-tint focus-visible:bg-landing-tint",
    "focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-landing-focus",
    "sm:min-h-11 sm:text-row/5.25 [&>[data-slot=icon]]:size-5",
    "[&>[data-slot=icon]]:text-landing-fg-muted",
  ),
};

const panelVariantStyles: Record<MenuVariant, string> = {
  default: "",
  marketing: cn("gap-0 rounded-landing-panel p-2 shadow-landing-menu"),
};

const EXIT_KEYFRAMES = "popover-out";

export function MenuItem(props: Readonly<MenuItemProps>) {
  const classes = cn(
    "flex min-h-9 w-full items-center gap-2.5 rounded-control-sm px-2.5 py-2 text-left text-sm/5",
    "no-underline [&>[data-slot=icon]]:size-4.5 [&>[data-slot=icon]]:shrink-0",
    "transition-colors duration-150 ease-quick pointer-coarse:min-h-11",
    "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
    "disabled:pointer-events-none disabled:opacity-45",
    toneStyles[props.tone ?? "default"],
    props.selected === true
      ? cn(
          "bg-accent-tint font-medium text-fg",
          "hover:bg-accent-tint focus-visible:bg-accent-tint",
        )
      : "",
    itemVariantStyles[props.variant ?? "default"],
    props.className,
  );

  if ("href" in props && props.href !== undefined) {
    const {
      children,
      className: _cn,
      href,
      ref,
      selected: _se,
      tone: _t,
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
    children,
    className: _cn,
    ref,
    selected: _se,
    tone: _t,
    type,
    variant: _v,
    ...rest
  } = props;

  return (
    <button className={classes} ref={ref} type={type ?? "button"} {...rest}>
      {children}
    </button>
  );
}

export function MenuPanel({
  className,
  onAnimationEnd,
  open,
  ref,
  side = "bottom",
  variant = "default",
  ...rest
}: Readonly<MenuPanelProps>) {
  const [mounted, setMounted] = useState(open);

  if (open !== mounted && (open || prefersReducedMotion())) {
    setMounted(open);
  }

  if (!mounted) {
    return null;
  }

  return (
    <div
      className={cn(
        "absolute z-50 flex flex-col gap-px rounded-menu bg-bg-popover p-1.5 shadow-popover",
        open ? "animate-popover-in" : "animate-popover-out",
        sideStyles[side],
        panelVariantStyles[variant],
        className,
      )}
      inert={!open}
      onAnimationEnd={(event) => {
        onAnimationEnd?.(event);

        if (!open && event.animationName === EXIT_KEYFRAMES) {
          setMounted(false);
        }
      }}
      ref={ref}
      {...rest}
    />
  );
}
