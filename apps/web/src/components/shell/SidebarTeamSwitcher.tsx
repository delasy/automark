"use client";

import { ChevronUpDownIcon } from "@heroicons/react/24/outline";
import type { TeamDto } from "@huglead/shared/dtos";
import { ActionHint, Button, cn, MenuItem, MenuPanel, useDismissable } from "@huglead/ui";
import { usePathname } from "next/navigation";
import { useCallback } from "react";
import { useTeams } from "../../hooks/useTeams";
import { useTruncatedText } from "../../hooks/useTruncatedText";
import { teamSwitchHref } from "../../lib/team-switch";
import { LogoTile } from "../LogoTile";
import { TeamAccessChip } from "../teams/TeamAccessChip";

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

function TeamSwitcherRow({ active, href, onNavigate, team }: Readonly<TeamSwitcherRowProps>) {
  const { ref, truncated } = useTruncatedText<HTMLAnchorElement>(team.name);

  return (
    <ActionHint className="flex flex-col" hint={truncated ? team.name : null}>
      <MenuItem
        aria-current={active ? "true" : undefined}
        className="gap-2"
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
      </MenuPanel>
    </div>
  );
}
