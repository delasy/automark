import { changelogCards } from "@huglead/shared/changelog";
import { OrganizationScopedShell } from "../../../components/layouts/OrganizationScopedShell";
import { RestrictedOrganizationAccessGuard } from "../../../components/organizations/RestrictedOrganizationAccess";
import { AppShell } from "../../../components/shell/AppShell";
import { appLayoutMetadata } from "../../../lib/app-metadata";

export const metadata = appLayoutMetadata;

export default function OrganizationLayout({
  children,
  params,
}: LayoutProps<"/[organizationSlug]">) {
  return (
    <OrganizationScopedShell params={params}>
      <AppShell updateCards={changelogCards}>
        <RestrictedOrganizationAccessGuard>{children}</RestrictedOrganizationAccessGuard>
      </AppShell>
    </OrganizationScopedShell>
  );
}
