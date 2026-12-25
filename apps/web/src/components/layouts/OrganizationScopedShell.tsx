import type { ReactNode } from "react";
import { withOrganizationSlug } from "../../middlewares/with-organization-slug";
import { OrganizationGate } from "../organizations/OrganizationGate";
import { AuthenticatedShell } from "./AuthenticatedShell";

interface OrganizationRouteParams {
  organizationSlug: string;
}

interface OrganizationScopedShellProps {
  children: ReactNode;
  params: Promise<OrganizationRouteParams>;
}

export async function OrganizationScopedShell({
  children,
  params,
}: Readonly<OrganizationScopedShellProps>) {
  const { organizationSlug } = await params;

  await withOrganizationSlug(organizationSlug);

  return (
    <AuthenticatedShell>
      <OrganizationGate organizationSlug={organizationSlug}>{children}</OrganizationGate>
    </AuthenticatedShell>
  );
}
