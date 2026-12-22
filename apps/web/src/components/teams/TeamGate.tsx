"use client";

import { routes } from "@automark/shared/constants";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { useTeams } from "../../hooks/useTeams";
import { AppBootSkeleton } from "../layouts/AppBootSkeleton";
import { ActiveTeamView } from "./ActiveTeamView";
import { TeamGateEmptyState } from "./TeamGateEmptyState";

interface TeamGateProps {
  children: ReactNode;
  teamSlug: string;
}

export function TeamGate({ children, teamSlug }: Readonly<TeamGateProps>) {
  const { data: teams, isPending } = useTeams();
  const team = teams?.find((candidate) => candidate.slug === teamSlug);

  if (isPending) {
    return <AppBootSkeleton />;
  }

  if (team === undefined) {
    return <TeamGateEmptyState />;
  }

  if (team.onboardingRequired) {
    redirect(routes.onboardingTeam(team.id));
  }

  return <ActiveTeamView team={team}>{children}</ActiveTeamView>;
}
