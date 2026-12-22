import { changelogCards } from "@automark/shared/changelog";
import { TeamScopedShell } from "../../../components/layouts/TeamScopedShell";
import { AppShell } from "../../../components/shell/AppShell";
import { RestrictedTeamAccessGuard } from "../../../components/teams/RestrictedTeamAccess";
import { appLayoutMetadata } from "../../../lib/app-metadata";

export const metadata = appLayoutMetadata;

export default function TeamLayout({ children, params }: LayoutProps<"/[teamSlug]">) {
  return (
    <TeamScopedShell params={params}>
      <AppShell updateCards={changelogCards}>
        <RestrictedTeamAccessGuard>{children}</RestrictedTeamAccessGuard>
      </AppShell>
    </TeamScopedShell>
  );
}
