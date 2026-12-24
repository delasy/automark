"use client";

import { CheckIcon } from "@heroicons/react/24/outline";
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

interface BaseMenuItemProps {
  children: ReactNode;
  className?: string;
  selected?: boolean;
  tone?: MenuItemTone;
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

const EXIT_KEYFRAMES = "popover-out";

export function MenuItem(props: Readonly<MenuItemProps>) {
  const selected = props.selected === true;

  const classes = cn(
    "flex min-h-9 w-full items-center gap-2.5 rounded-control-sm px-2.5 py-2 text-left text-sm/5",
    "no-underline [&>[data-slot=icon]]:size-4.5 [&>[data-slot=icon]]:shrink-0",
    "transition-colors duration-150 ease-quick pointer-coarse:min-h-11",
    "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
    "disabled:pointer-events-none disabled:opacity-45",
    toneStyles[props.tone ?? "default"],
    selected ? "bg-accent-wash font-medium text-fg" : "",
    props.className,
  );

  const content = (
    <>
      {props.children}
      {selected ? (
        <span className="ml-auto flex shrink-0">
          <CheckIcon aria-hidden="true" className="size-4 text-accent" />
        </span>
      ) : null}
    </>
  );

  if ("href" in props && props.href !== undefined) {
    const { children: _ch, className: _cn, href, ref, selected: _se, tone: _t, ...rest } = props;

    return (
      <NextLink className={classes} href={href} ref={ref} {...rest}>
        {content}
      </NextLink>
    );
  }

  const { children: _ch, className: _cn, ref, selected: _se, tone: _t, type, ...rest } = props;

  return (
    <button className={classes} ref={ref} type={type ?? "button"} {...rest}>
      {content}
    </button>
  );
}

export function MenuPanel({
  className,
  onAnimationEnd,
  open,
  ref,
  side = "bottom",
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
