"use client";

import { ArrowUpRightIcon } from "@heroicons/react/24/outline";
import { cn, Link } from "@huglead/ui";
import type { ReactNode } from "react";

type SidebarNavItemTone = "default" | "active" | "danger";
type SidebarNavItemVariant = "nav" | "menu";

interface SidebarNavItemBase {
  disabled?: boolean;
  disabledReasonId?: string;
  icon: ReactNode;
  label: string;
  tone?: SidebarNavItemTone;
  variant?: SidebarNavItemVariant;
}

type SidebarNavItemAsLink = SidebarNavItemBase & {
  external?: "sameTab" | "newTab";
  href: string;
  onClick?: () => void;
};

type SidebarNavItemAsButton = SidebarNavItemBase & {
  external?: never;
  href?: never;
  onClick: () => void;
};

export type SidebarNavItemProps = SidebarNavItemAsLink | SidebarNavItemAsButton;

const variantStyles: Record<SidebarNavItemVariant, string> = {
  menu: cn("min-h-9 rounded-control-sm py-2 pointer-coarse:min-h-11"),
  nav: cn("relative z-1 h-9 rounded-control font-medium pointer-coarse:h-11"),
};

const toneStyles: Record<SidebarNavItemVariant, Record<SidebarNavItemTone, string>> = {
  menu: {
    active: cn("text-fg hover:bg-bg-popover-hover"),
    danger: cn("text-danger hover:bg-danger-note [&>svg:first-child]:text-danger"),
    default: cn("text-fg hover:bg-bg-popover-hover"),
  },
  nav: {
    active: cn("text-fg [&>svg:first-child]:text-accent"),
    danger: cn("text-danger hover:bg-danger-note [&>svg:first-child]:text-danger"),
    default: cn("text-sidebar-ink hover:bg-white/45 hover:text-fg"),
  },
};

export function SidebarNavItem(props: Readonly<SidebarNavItemProps>) {
  const { disabled = false, icon, label, tone = "default", variant = "nav" } = props;

  const className = cn(
    "flex items-center gap-2.5 px-2.5 text-sm/5 hover:no-underline",
    "[&>svg:first-child]:text-sidebar-icon",
    "transition-[background-color,color] duration-150 ease-quick",
    "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
    variantStyles[variant],
    toneStyles[variant][tone],
  );

  const content = (
    <>
      {icon}
      <span>{label}</span>
      {props.external === "newTab" ? (
        <ArrowUpRightIcon aria-hidden="true" className="ml-auto size-3 shrink-0 text-fg-subtle" />
      ) : null}
    </>
  );

  if (disabled) {
    return (
      <span
        aria-describedby={props.disabledReasonId}
        aria-disabled="true"
        className={cn(className, "cursor-not-allowed opacity-45 hover:bg-transparent")}
        role={props.href === undefined ? "button" : "link"}
      >
        {content}
      </span>
    );
  }

  if (props.href === undefined) {
    return (
      <button className={cn(className, "w-full text-left")} onClick={props.onClick} type="button">
        {content}
      </button>
    );
  }

  if (props.external === "newTab") {
    return (
      <a
        className={className}
        href={props.href}
        onClick={props.onClick}
        rel="noopener noreferrer"
        target="_blank"
      >
        {content}
      </a>
    );
  }

  if (props.external === "sameTab") {
    return (
      <a className={className} href={props.href} onClick={props.onClick}>
        {content}
      </a>
    );
  }

  return (
    <Link
      aria-current={tone === "active" ? "page" : undefined}
      className={className}
      href={props.href}
      onClick={props.onClick}
    >
      {content}
    </Link>
  );
}
