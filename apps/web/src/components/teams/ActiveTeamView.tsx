"use client";

import type { TeamDto } from "@automark/shared/dtos";
import { type ReactNode, useEffect } from "react";
import { useAfterPageData } from "../../hooks/useAfterPageData";
import { useMarkTeamSeen } from "../../hooks/useMarkTeamSeen";
import { reportError } from "../../lib/error-reporting";
import { ActiveTeamProvider } from "../../providers/ActiveTeamProvider";

interface ActiveTeamViewProps {
  children: ReactNode;
  team: TeamDto;
}

export function ActiveTeamView({ children, team }: Readonly<ActiveTeamViewProps>) {
  const isAfterPageData = useAfterPageData();
  const markSeen = useMarkTeamSeen();
  const { mutate } = markSeen;
  const teamId = team.id;

  useEffect(() => {
    if (!isAfterPageData) {
      return;
    }

    mutate(
      { teamId },
      {
        onError: (error) => {
          reportError(error, { extra: { teamId } });
        },
      },
    );
  }, [isAfterPageData, mutate, teamId]);

  return <ActiveTeamProvider team={team}>{children}</ActiveTeamProvider>;
}
