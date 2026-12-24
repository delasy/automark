"use client";

import type { ChangelogCard } from "@huglead/shared/changelog";
import { routes } from "@huglead/shared/constants";
import { withReturnPath } from "@huglead/shared/utils";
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
    redirect(withReturnPath(routes.onboarding, routes.account));
  }

  return (
    <ActiveTeamProvider team={activeTeam}>
      <AppShell updateCards={updateCards}>{children}</AppShell>
    </ActiveTeamProvider>
  );
}
