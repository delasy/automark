"use client";

import { routes } from "@huglead/shared/constants";
import { Link, Text } from "@huglead/ui";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useCanSwitchOrganizations } from "../../hooks/useOrganizations";
import { isCappedPage } from "../../lib/capped-page";
import { opensWithoutPlan } from "../../lib/unpaid-access";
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
  const pathname = usePathname();

  if (
    organization.accessState === "normal" ||
    organization.viewerRole === "owner" ||
    opensWithoutPlan(pathname, organization)
  ) {
    return <>{children}</>;
  }

  return <RestrictedOrganizationAccessMessage />;
}

export function RestrictedOrganizationAccessMessage() {
  const { name } = useActiveOrganization();
  const pathname = usePathname();

  return (
    <AppPage capped={isCappedPage(pathname)} title={name}>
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
