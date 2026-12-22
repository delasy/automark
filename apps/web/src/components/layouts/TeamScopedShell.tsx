import type { ReactNode } from "react";
import { withTeamSlug } from "../../middlewares/with-team-slug";
import { TeamGate } from "../teams/TeamGate";
import { AuthenticatedShell } from "./AuthenticatedShell";

interface TeamRouteParams {
  teamSlug: string;
}

interface TeamScopedShellProps {
  children: ReactNode;
  params: Promise<TeamRouteParams>;
}

export async function TeamScopedShell({ children, params }: Readonly<TeamScopedShellProps>) {
  const { teamSlug } = await params;

  await withTeamSlug(teamSlug);

  return (
    <AuthenticatedShell>
      <TeamGate teamSlug={teamSlug}>{children}</TeamGate>
    </AuthenticatedShell>
  );
}
