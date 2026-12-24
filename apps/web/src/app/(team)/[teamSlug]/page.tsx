import { changelogItems } from "@huglead/shared/changelog";
import { TeamHomePage } from "../../../components/teams/TeamHomePage";
import type { HomeUpdate } from "../../../components/teams/home/HomeUpdateCard";

function findLatestUpdate(): HomeUpdate | null {
  const [latest] = changelogItems;

  if (latest === undefined) {
    return null;
  }

  const { date, description, id, title, version } = latest;

  return { date, description, id, title, version };
}

export default function TeamHome() {
  return <TeamHomePage latestUpdate={findLatestUpdate()} />;
}
