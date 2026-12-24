"use client";

import type { TeamDto } from "@huglead/shared/dtos";
import { cn, useSlidingIndicator } from "@huglead/ui";
import { usePathname } from "next/navigation";
import { useRef } from "react";
import { canManageTeam } from "../teams/members/team-permissions";
import type { SidebarNavEntry, SidebarNavMatch } from "./sidebar-view";
import { SidebarNavItem } from "./SidebarNavItem";

interface SidebarNavProps {
  activeTeam: TeamDto;
  disabled?: boolean;
  disabledReasonId?: string;
  entries: readonly SidebarNavEntry[];
  label: string;
  onNavigate: () => void;
}

const ACTIVE_ROW_SELECTOR = '[aria-current="page"]';

function isActive(pathname: string, href: string, match: SidebarNavMatch): boolean {
  if (pathname === href) {
    return true;
  }

  if (match === "exact") {
    return false;
  }

  return pathname.startsWith(`${href}/`);
}

export function SidebarNav({
  activeTeam,
  disabled = false,
  disabledReasonId,
  entries,
  label,
  onNavigate,
}: Readonly<SidebarNavProps>) {
  const pathname = usePathname();
  const canManage = canManageTeam(activeTeam.viewerRole);

  const rows = entries.flatMap((entry) => {
    if (entry.managerOnly === true && !canManage) {
      return [];
    }

    const href = entry.href(activeTeam.slug);
    return [{ active: isActive(pathname, href, entry.match), entry, href }];
  });

  const navRef = useRef<HTMLElement>(null);
  const highlightRef = useRef<HTMLSpanElement>(null);
  useSlidingIndicator(navRef, highlightRef, ACTIVE_ROW_SELECTOR, pathname);

  return (
    <nav aria-label={label} className="relative flex flex-col gap-0.5" ref={navRef}>
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute top-0 left-0 rounded-control bg-bg shadow-nav",
          "data-placed:transition-[translate,width,height] data-placed:duration-260",
          "data-placed:ease-travel",
        )}
        ref={highlightRef}
      />
      {rows.map(({ active, entry, href }) => {
        const Icon = entry.icon;

        return (
          <SidebarNavItem
            disabled={disabled}
            disabledReasonId={disabledReasonId}
            href={href}
            icon={<Icon className="size-4.5 shrink-0" />}
            key={entry.label}
            label={entry.label}
            onClick={onNavigate}
            tone={active ? "active" : "default"}
          />
        );
      })}
    </nav>
  );
}
