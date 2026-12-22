"use client";

import type { ChangelogCard } from "@automark/shared/changelog";
import { routes } from "@automark/shared/constants";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { useLandingTeam } from "../../hooks/useTeams";
import { ActiveTeamProvider } from "../../providers/ActiveTeamProvider";
import { AppBootSkeleton } from "../layouts/AppBootSkeleton";
import { AppShell } from "../shell/AppShell";

interface AccountShellProps {
  children: ReactNode;
  updateCards: ReadonlyArray<ChangelogCard>;
}

export function AccountShell({ children, updateCards }: Readonly<AccountShellProps>) {
  const { data: activeTeam, isPending } = useLandingTeam();

  if (isPending || activeTeam === undefined) {
    return <AppBootSkeleton />;
  }

  if (activeTeam === null) {
    redirect(routes.onboarding);
  }

  return (
    <ActiveTeamProvider team={activeTeam}>
      <AppShell updateCards={updateCards}>{children}</AppShell>
    </ActiveTeamProvider>
  );
}
