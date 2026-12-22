"use client";

import type { ChangelogCard } from "@automark/shared/changelog";
import { routes } from "@automark/shared/constants";
import type { TeamDto } from "@automark/shared/dtos";
import { cn, MonoLabel, Text } from "@automark/ui";
import { ArrowLeftIcon, LockClosedIcon } from "@heroicons/react/24/outline";
import { usePathname } from "next/navigation";
import { useId, type ReactNode, type Ref } from "react";
import {
  ACCOUNT_SETTINGS_NAV_ENTRIES,
  MAIN_NAV_ENTRIES,
  sidebarViewFor,
  TEAM_SETTINGS_NAV_ENTRIES,
  type SidebarView,
} from "./sidebar-view";
import { SidebarAccount } from "./SidebarAccount";
import { SidebarNav } from "./SidebarNav";
import { SidebarNavItem } from "./SidebarNavItem";
import { SidebarTeamSwitcher } from "./SidebarTeamSwitcher";
import { SidebarUpdateCards } from "./SidebarUpdateCards";
import { useSidebarPopover } from "./useSidebarPopover";
import {
  useSidebarViewMotion,
  type SidebarViewMotion,
  type SidebarViewPosition,
} from "./useSidebarViewMotion";

interface AppSidebarProps {
  activeTeam: TeamDto;
  collapsed: boolean;
  mobileOpen: boolean;
  onNavigate: () => void;
  ref: Ref<HTMLElement>;
  updateCards: ReadonlyArray<ChangelogCard>;
}

interface SidebarViewPaneProps {
  children: ReactNode;
  motion: SidebarViewMotion;
  view: SidebarView;
}

interface SidebarDisabledReasonProps {
  id: string;
}

interface SidebarBackProps {
  activeTeam: TeamDto;
  onNavigate: () => void;
}

interface SidebarTeamSettingsPaneProps {
  activeTeam: TeamDto;
  behindTeamPopover: boolean;
  motion: SidebarViewMotion;
  onNavigate: () => void;
  onTeamOpenChange: (open: boolean) => void;
  teamPopoverOpen: boolean;
}

interface SidebarAccountSettingsPaneProps {
  activeTeam: TeamDto;
  motion: SidebarViewMotion;
  onNavigate: () => void;
}

export const APP_SIDEBAR_ID = "app-sidebar";

const TEAM_ACCESS_RESTRICTED_REASON = "Unavailable while team access is restricted.";

const positionStyles: Record<SidebarViewPosition, string> = {
  center: cn("z-2 translate-x-0"),
  left: cn("z-1 -translate-x-full"),
  right: cn("z-1 translate-x-full"),
};

const BACK_ICON = <ArrowLeftIcon className="size-4 shrink-0" />;

function isSidebarNavDisabled(team: TeamDto): boolean {
  return team.accessState === "restricted" && team.viewerRole !== "owner";
}

function SidebarViewPane({ children, motion, view }: Readonly<SidebarViewPaneProps>) {
  return (
    <div
      className={cn(
        "col-start-1 row-start-1 flex min-h-0 min-w-0 flex-col gap-1 bg-bg-elevated px-2",
        "transition-transform duration-240 ease-travel motion-reduce:transition-none",
        positionStyles[motion.positionOf(view)],
        motion.isPainted(view) ? null : "invisible",
      )}
      inert={!motion.isShown(view)}
      ref={motion.panes[view]}
    >
      {children}
    </div>
  );
}

function SidebarDisabledReason({ id }: Readonly<SidebarDisabledReasonProps>) {
  return (
    <Text className="flex items-start gap-3 px-3 text-xs/4 text-fg-muted" id={id}>
      <LockClosedIcon aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
      {TEAM_ACCESS_RESTRICTED_REASON}
    </Text>
  );
}

function SidebarBack({ activeTeam, onNavigate }: Readonly<SidebarBackProps>) {
  return (
    <div className="flex shrink-0 flex-col">
      <SidebarNavItem
        href={routes.teamHome(activeTeam.slug)}
        icon={BACK_ICON}
        label="Back"
        onClick={onNavigate}
      />
    </div>
  );
}

function SidebarTeamSettingsPane({
  activeTeam,
  behindTeamPopover,
  motion,
  onNavigate,
  onTeamOpenChange,
  teamPopoverOpen,
}: Readonly<SidebarTeamSettingsPaneProps>) {
  const disabledReasonId = useId();
  const navDisabled = isSidebarNavDisabled(activeTeam);

  return (
    <SidebarViewPane motion={motion} view="team">
      <SidebarTeamSwitcher
        activeTeam={activeTeam}
        collapsed={false}
        onNavigate={onNavigate}
        onOpenChange={onTeamOpenChange}
        open={teamPopoverOpen}
      />

      <div className="flex min-h-0 flex-1 flex-col gap-1" inert={behindTeamPopover}>
        <SidebarBack activeTeam={activeTeam} onNavigate={onNavigate} />
        <MonoLabel className="shrink-0 px-2.5 pt-3 pb-1 uppercase">Team settings</MonoLabel>
        <div className="flex min-h-0 scrollbar-subtle flex-1 flex-col gap-2 overflow-y-auto overscroll-contain">
          <SidebarNav
            activeTeam={activeTeam}
            disabled={navDisabled}
            disabledReasonId={disabledReasonId}
            entries={TEAM_SETTINGS_NAV_ENTRIES}
            label="Team settings"
            onNavigate={onNavigate}
          />
          {navDisabled ? <SidebarDisabledReason id={disabledReasonId} /> : null}
        </div>
      </div>
    </SidebarViewPane>
  );
}

function SidebarAccountSettingsPane({
  activeTeam,
  motion,
  onNavigate,
}: Readonly<SidebarAccountSettingsPaneProps>) {
  return (
    <SidebarViewPane motion={motion} view="account">
      <SidebarBack activeTeam={activeTeam} onNavigate={onNavigate} />
      <MonoLabel className="shrink-0 px-2.5 pt-3 pb-1 uppercase">Account settings</MonoLabel>
      <div className="flex min-h-0 scrollbar-subtle flex-1 flex-col overflow-y-auto overscroll-contain">
        <SidebarNav
          activeTeam={activeTeam}
          entries={ACCOUNT_SETTINGS_NAV_ENTRIES}
          label="Account settings"
          onNavigate={onNavigate}
        />
      </div>
    </SidebarViewPane>
  );
}

export function AppSidebar({
  activeTeam,
  collapsed,
  mobileOpen,
  onNavigate,
  ref,
  updateCards,
}: Readonly<AppSidebarProps>) {
  const disabledReasonId = useId();
  const navDisabled = isSidebarNavDisabled(activeTeam);
  const pathname = usePathname();
  const view: SidebarView = sidebarViewFor(pathname, activeTeam.slug);
  const motion = useSidebarViewMotion(view);
  const popover = useSidebarPopover(view, mobileOpen, onNavigate);
  const behindTeamPopover = mobileOpen && popover.teamOpen;

  return (
    <div
      className={cn(
        "pointer-events-none fixed inset-y-0 left-0 z-50 w-[min(320px,85vw)]",
        "lg:pointer-events-auto lg:static lg:shrink-0",
        "lg:transition-[width] lg:duration-240 lg:ease-travel lg:motion-reduce:transition-none",
        collapsed ? "lg:w-0" : "lg:w-60",
      )}
    >
      <aside
        aria-label={mobileOpen ? "Main navigation" : undefined}
        aria-modal={mobileOpen ? true : undefined}
        className={cn(
          "pointer-events-auto flex h-full min-h-0 w-full flex-col gap-1 border-r border-border",
          "bg-bg-elevated px-2 pt-3 [--sidebar-bottom-pad:0.75rem] lg:w-60 lg:border-r-0",
          "pb-[calc(env(safe-area-inset-bottom)+var(--consent-height,0px)+var(--sidebar-bottom-pad))]",
          "lg:pb-(--sidebar-bottom-pad)",
          "[transition:translate_240ms_var(--ease-travel),opacity_150ms_var(--ease-quick),visibility_240ms]",
          "motion-reduce:transition-none",
          mobileOpen
            ? "visible translate-x-0 opacity-100"
            : "invisible -translate-x-full opacity-0",
          collapsed
            ? "lg:invisible lg:-translate-x-full lg:opacity-0"
            : "lg:visible lg:translate-x-0 lg:opacity-100",
        )}
        id={APP_SIDEBAR_ID}
        onBlurCapture={motion.onBlurCapture}
        onKeyDownCapture={motion.onKeyDownCapture}
        onPointerDownCapture={motion.onPointerDownCapture}
        ref={ref}
        role={mobileOpen ? "dialog" : undefined}
        tabIndex={-1}
      >
        <div className="-mx-2 grid min-h-0 flex-1 overflow-x-clip">
          <SidebarViewPane motion={motion} view="main">
            <SidebarTeamSwitcher
              activeTeam={activeTeam}
              collapsed={false}
              onNavigate={popover.handleNavigate}
              onOpenChange={popover.handleTeamOpenChange}
              open={popover.teamOpen && view === "main"}
            />

            <div className="flex min-h-0 flex-1 flex-col gap-2" inert={behindTeamPopover}>
              <div className="flex min-h-0 scrollbar-subtle flex-1 flex-col gap-2 overflow-y-auto overscroll-contain">
                <SidebarNav
                  activeTeam={activeTeam}
                  disabled={navDisabled}
                  disabledReasonId={disabledReasonId}
                  entries={MAIN_NAV_ENTRIES}
                  label="Sidebar"
                  onNavigate={popover.handleNavigate}
                />
                {navDisabled ? <SidebarDisabledReason id={disabledReasonId} /> : null}
              </div>
              <SidebarUpdateCards cards={updateCards} collapsed={false} />
            </div>
          </SidebarViewPane>

          <SidebarTeamSettingsPane
            activeTeam={activeTeam}
            behindTeamPopover={behindTeamPopover}
            motion={motion}
            onNavigate={popover.handleNavigate}
            onTeamOpenChange={popover.handleTeamOpenChange}
            teamPopoverOpen={popover.teamOpen && view === "team"}
          />
          <SidebarAccountSettingsPane
            activeTeam={activeTeam}
            motion={motion}
            onNavigate={popover.handleNavigate}
          />
        </div>

        <SidebarAccount
          collapsed={false}
          disabledReasonId={disabledReasonId}
          disabledTeamActions={isSidebarNavDisabled(activeTeam)}
          onNavigate={popover.handleNavigate}
          onOpenChange={popover.handleAccountOpenChange}
          open={popover.accountOpen}
        />
      </aside>
    </div>
  );
}
