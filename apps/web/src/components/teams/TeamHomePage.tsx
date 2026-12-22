"use client";

import { Heading, Text } from "@automark/ui";
import { useActiveTeam } from "../../providers/ActiveTeamProvider";

export function TeamHomePage() {
  const team = useActiveTeam();

  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-2 py-16 text-center">
      <Heading level={1}>Welcome to {team.name}</Heading>
      <Text className="text-fg-muted">This is your team's home. Your product goes here.</Text>
    </div>
  );
}
