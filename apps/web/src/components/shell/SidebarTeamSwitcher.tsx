"use client";

import { ChevronUpDownIcon, Cog6ToothIcon, PlusIcon } from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import type { TeamDto } from "@huglead/shared/dtos";
import {
  ActionHint,
  Button,
  ButtonIcon,
  cn,
  MenuItem,
  MenuPanel,
  useDismissable,
} from "@huglead/ui";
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

const PLUS_ICON = <PlusIcon className="size-4.5 flex-shrink-0" />;

function TeamSwitcherRow({ active, href, onNavigate, team }: Readonly<TeamSwitcherRowProps>) {
  const { ref, truncated } = useTruncatedText<HTMLAnchorElement>(team.name);

  return (
    <ActionHint className="flex flex-col" hint={truncated ? team.name : null}>
      <div className="relative flex flex-col">
        <MenuItem
          aria-current={active ? "true" : undefined}
          className="gap-2 pr-9"
          href={href}
          onClick={onNavigate}
          ref={ref}
          selected={active}
        >
          <span className="min-w-0 flex-1 truncate" data-truncates="">
            {team.name}
          </span>
          <TeamAccessChip accessState={team.accessState} />
        </MenuItem>

        <span className="absolute top-1/2 right-1 flex -translate-y-1/2">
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
            "h-11 w-full min-w-0 justify-start gap-2.5 pr-2.5 pl-2",
            collapsed ? "justify-center" : null,
          )}
          color="neutral"
          data-popup-open={open ? "" : undefined}
          onClick={() => onOpenChange(!open)}
          ref={trigger.ref}
          variant="plain"
        >
          <LogoTile />

          {collapsed ? null : (
            <>
              <span
                className="min-w-0 flex-1 truncate text-left text-card/5 font-semibold text-fg"
                data-truncates=""
              >
                {activeTeam.name}
              </span>
              <ChevronUpDownIcon />
            </>
          )}
        </Button>
      </ActionHint>

      <MenuPanel className="top-full left-0 z-30 mt-1 w-66 origin-top-left" open={open}>
        {teams?.map((team) => (
          <TeamSwitcherRow
            active={team.id === activeTeam.id}
            href={teamSwitchHref(pathname, activeTeam.slug, team.slug)}
            key={team.id}
            onNavigate={onNavigate}
            team={team}
          />
        ))}

        <div className="my-1 h-px shrink-0 bg-border" />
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
