import { TeamHomePage } from "../../../components/teams/TeamHomePage";

export default async function TeamHome({ params }: PageProps<"/[teamSlug]">) {
  const { teamSlug } = await params;

  return <TeamHomePage teamSlug={teamSlug} />;
}
