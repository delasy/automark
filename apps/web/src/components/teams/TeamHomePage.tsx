"use client";

import { useActiveTeam } from "../../providers/ActiveTeamProvider";
import { AppPage } from "../shell/AppPage";
import { HomeBanner } from "./home/HomeBanner";
import { HomeManagedMembersCard, HomeMembersCard } from "./home/HomeMembersCard";
import { HomePlanCard } from "./home/HomePlanCard";
import { HomeUpdateCard, type HomeUpdate } from "./home/HomeUpdateCard";
import { canManageTeam } from "./members/team-permissions";

interface TeamHomePageProps {
  latestUpdate: HomeUpdate | null;
}

export function TeamHomePage({ latestUpdate }: Readonly<TeamHomePageProps>) {
  const team = useActiveTeam();

  return (
    <AppPage title="Home">
      <div className="flex flex-col gap-3.5">
        <HomeBanner teamName={team.name} />

        <div className="grid gap-3.5 lg:auto-cols-fr lg:grid-flow-col">
          {canManageTeam(team.viewerRole) ? (
            <>
              <HomeManagedMembersCard team={team} />
              <HomePlanCard team={team} />
            </>
          ) : (
            <HomeMembersCard team={team} />
          )}

          {latestUpdate === null ? null : <HomeUpdateCard update={latestUpdate} />}
        </div>
      </div>
    </AppPage>
  );
}
