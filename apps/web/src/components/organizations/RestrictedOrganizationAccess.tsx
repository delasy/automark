"use client";

import { routes } from "@huglead/shared/constants";
import { Link, Text } from "@huglead/ui";
import type { ReactNode } from "react";
import { useCanSwitchOrganizations } from "../../hooks/useOrganizations";
import { useActiveOrganization } from "../../providers/ActiveOrganizationProvider";
import { AppPage } from "../shell/AppPage";
import { AccessLockedNotice } from "./AccessLockedNotice";
import { LeaveOrganizationButton } from "./members/LeaveOrganizationButton";

interface RestrictedOrganizationAccessGuardProps {
  children: ReactNode;
}

export function RestrictedOrganizationAccessGuard({
  children,
}: Readonly<RestrictedOrganizationAccessGuardProps>) {
  const organization = useActiveOrganization();

  if (organization.accessState === "normal" || organization.viewerRole === "owner") {
    return <>{children}</>;
  }

  return <RestrictedOrganizationAccessMessage />;
}

export function RestrictedOrganizationAccessMessage() {
  return (
    <AppPage title="Home">
      <OrganizationAccessLockedMessage
        heading="Access restricted"
        reason="The subscription isn't active. Please contact the owner."
      />
    </AppPage>
  );
}

interface OrganizationAccessLockedMessageProps {
  heading: string;
  reason: ReactNode;
}

function OrganizationAccessLockedMessage({
  heading,
  reason,
}: Readonly<OrganizationAccessLockedMessageProps>) {
  const organization = useActiveOrganization();
  const canSwitchOrganizations = useCanSwitchOrganizations();

  return (
    <AccessLockedNotice heading={heading} reason={reason}>
      <Text className="mt-3.5 mb-5 text-card/5.5 text-balance text-fg-muted">
        {canSwitchOrganizations
          ? "You can choose another organization from the switcher or continue to your "
          : "You can continue to your "}
        <Link className="font-medium" href={routes.account}>
          Account
        </Link>
        .
      </Text>
      {organization.viewerRole === "owner" ? null : (
        <LeaveOrganizationButton size="md" organizationId={organization.id} />
      )}
    </AccessLockedNotice>
  );
}
