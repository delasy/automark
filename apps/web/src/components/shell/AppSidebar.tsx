"use client";

import type { ChangelogCard } from "@huglead/shared/changelog";
import type { OrganizationDto } from "@huglead/shared/dtos";
import { cn } from "@huglead/ui";
import { usePathname } from "next/navigation";
import type { Ref } from "react";
import { canOpenSettings, isSettingsPath } from "../../lib/settings-sections";
import { SidebarAccount } from "./SidebarAccount";
import { SidebarNav } from "./SidebarNav";
import { SidebarOrganizationSwitcher } from "./SidebarOrganizationSwitcher";
import { SidebarSettingsNav } from "./SidebarSettingsNav";
import { SidebarUpdateCards } from "./SidebarUpdateCards";
import { useSidebarPopover } from "./useSidebarPopover";

interface AppSidebarProps {
  activeOrganization: OrganizationDto;
  collapsed: boolean;
  mobileOpen: boolean;
  onNavigate: () => void;
  ref: Ref<HTMLElement>;
  updateCards: ReadonlyArray<ChangelogCard>;
}

export const APP_SIDEBAR_ID = "app-sidebar";

export function AppSidebar({
  activeOrganization,
  collapsed,
  mobileOpen,
  onNavigate,
  ref,
  updateCards,
}: Readonly<AppSidebarProps>) {
  const popover = useSidebarPopover(mobileOpen, onNavigate);
  const pathname = usePathname();
  const inSettings =
    canOpenSettings(activeOrganization) && isSettingsPath(pathname, activeOrganization.slug);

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
        <SidebarOrganizationSwitcher
          activeOrganization={activeOrganization}
          collapsed={false}
          onNavigate={popover.handleNavigate}
          onOpenChange={popover.handleOrganizationOpenChange}
          open={popover.organizationOpen}
        />

        <div
          className="mt-3.5 flex min-h-0 flex-1 flex-col gap-2"
          inert={mobileOpen && popover.organizationOpen}
        >
          <div className="-mx-1 -mb-1 min-h-0 scrollbar-subtle flex-1 overflow-y-auto overscroll-contain px-1 pb-1">
            {inSettings ? (
              <SidebarSettingsNav
                activeOrganization={activeOrganization}
                onNavigate={popover.handleNavigate}
              />
            ) : (
              <SidebarNav
                activeOrganization={activeOrganization}
                onNavigate={popover.handleNavigate}
              />
            )}
          </div>
          {inSettings ? null : <SidebarUpdateCards cards={updateCards} collapsed={false} />}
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
