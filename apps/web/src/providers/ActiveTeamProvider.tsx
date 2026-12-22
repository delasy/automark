"use client";

import type { TeamDto, TeamRole } from "@automark/shared/dtos";
import { createContext, use, type ReactNode } from "react";

const ActiveTeamContext = createContext<TeamDto | null>(null);
const ActiveTeamRoleContext = createContext<TeamRole | null>(null);

interface ActiveTeamProviderProps {
  children: ReactNode;
  team: TeamDto;
}

export function ActiveTeamProvider({ children, team }: Readonly<ActiveTeamProviderProps>) {
  return (
    <ActiveTeamContext.Provider value={team}>
      <ActiveTeamRoleContext.Provider value={team.viewerRole}>
        {children}
      </ActiveTeamRoleContext.Provider>
    </ActiveTeamContext.Provider>
  );
}

export function useActiveTeam(): TeamDto {
  const ctx = use(ActiveTeamContext);

  if (!ctx) {
    throw new Error("useActiveTeam must be used inside <ActiveTeamProvider>");
  }

  return ctx;
}

export function useActiveTeamRole(): TeamRole {
  const role = use(ActiveTeamRoleContext);

  if (role === null) {
    throw new Error("useActiveTeamRole must be used inside <ActiveTeamProvider>");
  }

  return role;
}
