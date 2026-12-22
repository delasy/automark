"use client";

import { routes } from "@automark/shared/constants";
import { Link, Text } from "@automark/ui";
import type { ReactNode } from "react";
import { useActiveTeam } from "../../providers/ActiveTeamProvider";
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
    <TeamAccessLockedMessage
      heading="Team access restricted"
      reason="Please contact the team owner."
    />
  );
}

interface TeamAccessLockedMessageProps {
  heading: string;
  reason: ReactNode;
}

function TeamAccessLockedMessage({ heading, reason }: Readonly<TeamAccessLockedMessageProps>) {
  const team = useActiveTeam();

  return (
    <AccessLockedNotice heading={heading} reason={reason}>
      <Text className="text-sm text-fg-muted">
        You can choose another team from the switcher or continue to your{" "}
        <Link className="underline underline-offset-2" href={routes.account}>
          Account
        </Link>
        .
      </Text>
      {team.viewerRole === "owner" ? null : <LeaveTeamButton teamId={team.id} />}
    </AccessLockedNotice>
  );
}
