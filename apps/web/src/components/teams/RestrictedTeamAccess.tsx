"use client";

import { routes } from "@huglead/shared/constants";
import { Link, Text } from "@huglead/ui";
import type { ReactNode } from "react";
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
        heading="Team access restricted"
        reason="Please contact the team owner."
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

  return (
    <AccessLockedNotice heading={heading} reason={reason}>
      <Text className="mt-3.5 mb-5 text-card/5.5 text-balance text-fg-muted">
        You can choose another team from the switcher or continue to your{" "}
        <Link className="font-medium" href={routes.account}>
          Account
        </Link>
        .
      </Text>
      {team.viewerRole === "owner" ? null : <LeaveTeamButton size="md" teamId={team.id} />}
    </AccessLockedNotice>
  );
}
