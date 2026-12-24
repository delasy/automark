"use client";

import type { ChangelogCard } from "@huglead/shared/changelog";
import { routes } from "@huglead/shared/constants";
import type { TeamDto } from "@huglead/shared/dtos";
import { cn } from "@huglead/ui";
import type { Ref } from "react";
import { useCanSwitchTeams } from "../../hooks/useTeams";
import { SidebarAccount } from "./SidebarAccount";
import { SidebarBrand } from "./SidebarBrand";
import { SidebarNav } from "./SidebarNav";
import { SidebarTeamSwitcher } from "./SidebarTeamSwitcher";
import { SidebarUpdateCards } from "./SidebarUpdateCards";
import { useSidebarPopover } from "./useSidebarPopover";

interface AppSidebarProps {
  activeTeam: TeamDto;
  collapsed: boolean;
  mobileOpen: boolean;
  onNavigate: () => void;
  ref: Ref<HTMLElement>;
  updateCards: ReadonlyArray<ChangelogCard>;
}

export const APP_SIDEBAR_ID = "app-sidebar";

export function AppSidebar({
  activeTeam,
  collapsed,
  mobileOpen,
  onNavigate,
  ref,
  updateCards,
}: Readonly<AppSidebarProps>) {
  const canSwitchTeams = useCanSwitchTeams();
  const popover = useSidebarPopover(mobileOpen, onNavigate);

  return (
    <div
      className={cn(
        "pointer-events-none fixed inset-y-0 left-0 z-50 w-[min(300px,85vw)]",
        "lg:pointer-events-auto lg:sticky lg:top-0 lg:z-30 lg:h-dvh lg:shrink-0",
        "lg:transition-[width] lg:duration-240 lg:ease-travel lg:motion-reduce:transition-none",
        collapsed ? "lg:w-0" : "lg:w-58",
      )}
    >
      <aside
        aria-label={mobileOpen ? "Main navigation" : undefined}
        aria-modal={mobileOpen ? true : undefined}
        className={cn(
          "pointer-events-auto flex h-full min-h-0 w-full flex-col outline-none",
          "bg-linear-to-b/srgb from-sky-drawer to-sky-low shadow-drawer",
          "pt-3.5 pr-2 pl-3.5 [--sidebar-bottom-pad:0.875rem]",
          "lg:w-58 lg:bg-none lg:shadow-none",
          "pb-[calc(env(safe-area-inset-bottom)+var(--consent-height,0px)+var(--sidebar-bottom-pad))]",
          "lg:pb-(--sidebar-bottom-pad)",
          mobileOpen
            ? cn(
                "visible translate-x-0 opacity-100",
                "[transition:translate_240ms_var(--ease-travel),opacity_150ms_var(--ease-quick)]",
              )
            : cn(
                "invisible -translate-x-full opacity-0",
                "[transition:translate_240ms_var(--ease-travel),opacity_150ms_var(--ease-quick),visibility_240ms]",
              ),
          "motion-reduce:transition-none",
          collapsed
            ? "lg:invisible lg:-translate-x-full lg:opacity-0"
            : "lg:visible lg:translate-x-0 lg:opacity-100",
        )}
        id={APP_SIDEBAR_ID}
        ref={ref}
        role={mobileOpen ? "dialog" : undefined}
        tabIndex={-1}
      >
        {canSwitchTeams ? (
          <SidebarTeamSwitcher
            activeTeam={activeTeam}
            collapsed={false}
            onNavigate={popover.handleNavigate}
            onOpenChange={popover.handleTeamOpenChange}
            open={popover.teamOpen}
          />
        ) : (
          <SidebarBrand
            href={routes.teamHome(activeTeam.slug)}
            onNavigate={popover.handleNavigate}
          />
        )}

        <div
          className="mt-3.5 flex min-h-0 flex-1 flex-col gap-2"
          inert={mobileOpen && canSwitchTeams && popover.teamOpen}
        >
          <div className="-mx-1 -mb-1 min-h-0 scrollbar-subtle flex-1 overflow-y-auto overscroll-contain px-1 pb-1">
            <SidebarNav activeTeam={activeTeam} onNavigate={popover.handleNavigate} />
          </div>
          <SidebarUpdateCards cards={updateCards} collapsed={false} />
        </div>

        <SidebarAccount
          collapsed={false}
          onNavigate={popover.handleNavigate}
          onOpenChange={popover.handleAccountOpenChange}
          open={popover.accountOpen}
        />
      </aside>
    </div>
  );
}
