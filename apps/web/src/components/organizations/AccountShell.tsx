"use client";

import type { ChangelogCard } from "@huglead/shared/changelog";
import { routes } from "@huglead/shared/constants";
import { withReturnPath } from "@huglead/shared/utils";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { useLandingOrganization } from "../../hooks/useOrganizations";
import { ActiveOrganizationProvider } from "../../providers/ActiveOrganizationProvider";
import { AppBootSkeleton } from "../layouts/AppBootSkeleton";
import { AppShell } from "../shell/AppShell";

interface AccountShellProps {
  children: ReactNode;
  updateCards: ReadonlyArray<ChangelogCard>;
}

export function AccountShell({ children, updateCards }: Readonly<AccountShellProps>) {
  const { data: activeOrganization, isPending } = useLandingOrganization();

  if (isPending || activeOrganization === undefined) {
    return <AppBootSkeleton />;
  }

  if (activeOrganization === null) {
    redirect(withReturnPath(routes.onboarding, routes.account));
  }

  return (
    <ActiveOrganizationProvider organization={activeOrganization}>
      <AppShell updateCards={updateCards}>{children}</AppShell>
    </ActiveOrganizationProvider>
  );
}
