"use client";

import { ArrowLeftIcon, LockClosedIcon } from "@heroicons/react/24/outline";
import type { ChangelogCard } from "@huglead/shared/changelog";
import { routes } from "@huglead/shared/constants";
import type { TeamDto } from "@huglead/shared/dtos";
import { cn, Text } from "@huglead/ui";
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

interface SidebarGroupLabelProps {
  children: string;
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

const NAV_SCROLL_CLASS = cn(
  "-mx-1 -mb-1 flex min-h-0 scrollbar-subtle flex-1 flex-col overflow-y-auto overscroll-contain px-1 pb-1",
);

const TEAM_ACCESS_RESTRICTED_REASON = "Unavailable while team access is restricted.";

const positionStyles: Record<SidebarViewPosition, string> = {
  center: cn("z-2 translate-x-0"),
  left: cn("z-1 -translate-x-full"),
  right: cn("z-1 translate-x-full"),
};

const BACK_ICON = <ArrowLeftIcon className="size-4.5 shrink-0" />;

function isSidebarNavDisabled(team: TeamDto): boolean {
  return team.accessState === "restricted" && team.viewerRole !== "owner";
}

function SidebarViewPane({ children, motion, view }: Readonly<SidebarViewPaneProps>) {
  return (
    <div
      className={cn(
        "col-start-1 row-start-1 flex min-h-0 min-w-0 flex-col pr-2 pl-3.5",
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
    <Text className="flex items-start gap-2.5 px-2.5 text-dense/4.5 text-fg-soft" id={id}>
      <LockClosedIcon aria-hidden="true" className="mt-px size-4 shrink-0" />
      {TEAM_ACCESS_RESTRICTED_REASON}
    </Text>
  );
}

function SidebarGroupLabel({ children }: Readonly<SidebarGroupLabelProps>) {
  return (
    <Text as="div" className="shrink-0 px-2.5 pt-4 pb-1.5 text-chip/4.5 text-sidebar-label">
      {children}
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

      <div className="mt-3.5 flex min-h-0 flex-1 flex-col" inert={behindTeamPopover}>
        <SidebarBack activeTeam={activeTeam} onNavigate={onNavigate} />
        <SidebarGroupLabel>Team settings</SidebarGroupLabel>
        <div className={cn(NAV_SCROLL_CLASS, "gap-2")}>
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
      <SidebarGroupLabel>Account settings</SidebarGroupLabel>
      <div className={NAV_SCROLL_CLASS}>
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
        <div
          className={cn(
            "-mr-2 -ml-3.5 grid min-h-0 flex-1",
            motion.sliding ? "overflow-x-clip" : null,
          )}
        >
          <SidebarViewPane motion={motion} view="main">
            <SidebarTeamSwitcher
              activeTeam={activeTeam}
              collapsed={false}
              onNavigate={popover.handleNavigate}
              onOpenChange={popover.handleTeamOpenChange}
              open={popover.teamOpen && view === "main"}
            />

            <div className="mt-3.5 flex min-h-0 flex-1 flex-col gap-2" inert={behindTeamPopover}>
              <div className={cn(NAV_SCROLL_CLASS, "gap-2")}>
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
