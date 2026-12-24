"use client";

import { routes } from "@huglead/shared/constants";
import { Link, Text } from "@huglead/ui";
import type { ReactNode } from "react";
import { useCanSwitchTeams } from "../../hooks/useTeams";
import { useActiveTeam } from "../../providers/ActiveTeamProvider";
import { AppPage } from "../shell/AppPage";
import { AccessLockedNotice } from "./AccessLockedNotice";
import { LeaveTeamButton } from "./members/LeaveTeamButton";

interface RestrictedTeamAccessGuardProps {
  children: ReactNode;
}

export function RestrictedTeamAccessGuard({ children }: Readonly<RestrictedTeamAccessGuardProps>) {
  const team = useActiveTeam();

  if (team.accessState === "normal" || team.viewerRole === "owner") {
    return <>{children}</>;
  }

  return <RestrictedTeamAccessMessage />;
}

export function RestrictedTeamAccessMessage() {
  return (
    <AppPage title="Home">
      <TeamAccessLockedMessage
        heading="Access restricted"
        reason="The subscription isn't active. Please contact the owner."
      />
    </AppPage>
  );
}

interface TeamAccessLockedMessageProps {
  heading: string;
  reason: ReactNode;
}

function TeamAccessLockedMessage({ heading, reason }: Readonly<TeamAccessLockedMessageProps>) {
  const team = useActiveTeam();
  const canSwitchTeams = useCanSwitchTeams();

  return (
    <AccessLockedNotice heading={heading} reason={reason}>
      <Text className="mt-3.5 mb-5 text-card/5.5 text-balance text-fg-muted">
        {canSwitchTeams
          ? "You can choose another team from the switcher or continue to your "
          : "You can continue to your "}
        <Link className="font-medium" href={routes.account}>
          Account
        </Link>
        .
      </Text>
      {team.viewerRole === "owner" ? null : <LeaveTeamButton size="md" teamId={team.id} />}
    </AccessLockedNotice>
  );
}
