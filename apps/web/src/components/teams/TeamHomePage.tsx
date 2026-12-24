"use client";

import { Heading, Text } from "@huglead/ui";
import { useActiveTeam } from "../../providers/ActiveTeamProvider";
import { AppPage } from "../shell/AppPage";

export function TeamHomePage() {
  const team = useActiveTeam();

  return (
    <AppPage title="Home">
      <div className="flex flex-col gap-2 rounded-panel bg-bg px-7 py-8 shadow-panel">
        <Heading level={2}>Welcome to {team.name}</Heading>
        <Text className="text-fg-muted">This is your team's home. Your product goes here.</Text>
      </div>
    </AppPage>
  );
}
