"use client";

import { routes } from "@automark/shared/constants";
import type { TeamDto } from "@automark/shared/dtos";
import {
  ActionHint,
  Button,
  ButtonIcon,
  cn,
  MenuItem,
  MenuPanel,
  useDismissable,
} from "@automark/ui";
import { CheckIcon, ChevronUpDownIcon, Cog6ToothIcon, PlusIcon } from "@heroicons/react/24/outline";
import { usePathname } from "next/navigation";
import { useCallback } from "react";
import { useTeams } from "../../hooks/useTeams";
import { useTruncatedText } from "../../hooks/useTruncatedText";
import { stashOnboardingReturnTeam } from "../../lib/onboarding-return-team";
import { teamSwitchHref } from "../../lib/team-switch";
import { LogoTile } from "../LogoTile";
import { TeamAccessChip } from "../teams/TeamAccessChip";
import { SidebarNavItem } from "./SidebarNavItem";

interface SidebarTeamSwitcherProps {
  activeTeam: TeamDto;
  collapsed: boolean;
  onNavigate: () => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}

interface TeamSwitcherRowProps {
  active: boolean;
  href: string;
  onNavigate: () => void;
  team: TeamDto;
}

const PLUS_ICON = <PlusIcon className="size-4 flex-shrink-0" />;

function TeamSwitcherRow({ active, href, onNavigate, team }: Readonly<TeamSwitcherRowProps>) {
  const { ref, truncated } = useTruncatedText<HTMLAnchorElement>(team.name);

  return (
    <ActionHint className="flex flex-col" hint={truncated ? team.name : null}>
      <div className="group/team-row relative flex flex-col">
        <MenuItem
          aria-current={active ? "true" : undefined}
          className={cn("pr-10", active ? "text-fg pointer-coarse:pr-16" : null)}
          href={href}
          onClick={onNavigate}
          ref={ref}
          tone="muted"
        >
          <span className="flex min-w-0 flex-1 items-center gap-1.5">
            <span className="min-w-0 flex-1 truncate font-medium" data-truncates="">
              {team.name}
            </span>
            <TeamAccessChip accessState={team.accessState} />
          </span>
          {active ? (
            <CheckIcon
              aria-hidden="true"
              className={cn(
                "absolute top-1/2 right-2.5 size-4 shrink-0 -translate-y-1/2 text-accent-ink",
                "transition-opacity duration-150 ease-quick motion-reduce:transition-none",
                "group-hover/team-row:opacity-0 group-has-focus-visible/team-row:opacity-0",
                "pointer-coarse:right-10 pointer-coarse:opacity-100",
              )}
            />
          ) : null}
        </MenuItem>

        <span
          className={cn(
            "absolute top-1/2 right-1 flex -translate-y-1/2 opacity-0",
            "transition-opacity duration-150 ease-quick motion-reduce:transition-none",
            "group-hover/team-row:opacity-100 group-has-focus-visible/team-row:opacity-100",
            "pointer-coarse:opacity-100",
          )}
        >
          <ButtonIcon
            aria-label={`Team settings for ${team.name}`}
            href={routes.teamSettings(team.slug)}
            onClick={onNavigate}
            size="sm"
            variant="row"
          >
            <Cog6ToothIcon aria-hidden="true" className="size-4" />
          </ButtonIcon>
        </span>
      </div>
    </ActionHint>
  );
}

export function SidebarTeamSwitcher({
  activeTeam,
  collapsed,
  onNavigate,
  onOpenChange,
  open,
}: Readonly<SidebarTeamSwitcherProps>) {
  const { data: teams } = useTeams();
  const pathname = usePathname();
  const trigger = useTruncatedText<HTMLButtonElement>(activeTeam.name);

  useDismissable(
    open,
    useCallback(() => onOpenChange(false), [onOpenChange]),
  );

  const handleCreateTeam = useCallback(() => {
    stashOnboardingReturnTeam(activeTeam.id);
    onNavigate();
  }, [activeTeam.id, onNavigate]);

  return (
    <div className="relative shrink-0" onClick={(event) => event.stopPropagation()}>
      <ActionHint
        className="flex flex-col"
        hint={trigger.truncated && !open ? activeTeam.name : null}
      >
        <Button
          aria-expanded={open}
          className={cn(
            "h-11 w-full min-w-0 justify-start gap-2.5 px-2",
            collapsed ? "justify-center" : null,
          )}
          color="neutral"
          data-popup-open={open ? "" : undefined}
          onClick={() => onOpenChange(!open)}
          ref={trigger.ref}
          variant="plain"
        >
          <LogoTile className="size-5.5" />

          {collapsed ? null : (
            <>
              <span
                className="min-w-0 flex-1 truncate text-left text-dense/4 font-semibold text-fg"
                data-truncates=""
              >
                {activeTeam.name}
              </span>
              <ChevronUpDownIcon className="size-4 flex-shrink-0 text-fg-subtle" />
            </>
          )}
        </Button>
      </ActionHint>

      <MenuPanel className="top-full right-0 left-0 z-30 mt-1" open={open}>
        {teams?.map((team) => (
          <TeamSwitcherRow
            active={team.id === activeTeam.id}
            href={teamSwitchHref(pathname, activeTeam.slug, team.slug)}
            key={team.id}
            onNavigate={onNavigate}
            team={team}
          />
        ))}

        <div className="-mx-1 my-0.5 border-t border-popover-line" />
        <SidebarNavItem
          href={routes.onboardingNewTeam}
          icon={PLUS_ICON}
          label="Create team"
          onClick={handleCreateTeam}
          variant="menu"
        />
      </MenuPanel>
    </div>
  );
}
