"use client";

import type { OrganizationDto } from "@huglead/shared/dtos";
import { type ReactNode, useEffect } from "react";
import { useAfterPageData } from "../../hooks/useAfterPageData";
import { useMarkOrganizationSeen } from "../../hooks/useMarkOrganizationSeen";
import { reportError } from "../../lib/error-reporting";
import { ActiveOrganizationProvider } from "../../providers/ActiveOrganizationProvider";

interface ActiveOrganizationViewProps {
  children: ReactNode;
  organization: OrganizationDto;
}

export function ActiveOrganizationView({
  children,
  organization,
}: Readonly<ActiveOrganizationViewProps>) {
  const isAfterPageData = useAfterPageData();
  const markSeen = useMarkOrganizationSeen();
  const { mutate } = markSeen;
  const organizationId = organization.id;

  useEffect(() => {
    if (!isAfterPageData) {
      return;
    }

    mutate(
      { organizationId },
      {
        onError: (error) => {
          reportError(error, { extra: { organizationId } });
        },
      },
    );
  }, [isAfterPageData, mutate, organizationId]);

  return (
    <ActiveOrganizationProvider organization={organization}>{children}</ActiveOrganizationProvider>
  );
}
