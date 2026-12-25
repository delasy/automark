"use client";

import { routes } from "@huglead/shared/constants";
import type { OrganizationDto } from "@huglead/shared/dtos";
import { Button } from "@huglead/ui";
import { redirect } from "next/navigation";
import { useLeadsWaiting } from "../../hooks/useLeadsWaiting";
import { LoadErrorRetry } from "../LoadErrorRetry";
import { AccessLockedNotice } from "../organizations/AccessLockedNotice";
import { LeadsSkeleton } from "./LeadsSkeleton";

interface LockedLeadsProps {
  organization: OrganizationDto;
}

function lockedHeading(count: number): string {
  if (count === 0) {
    return "Leads are locked";
  }

  return count === 1 ? "1 lead is waiting" : `${String(count)} leads are waiting`;
}

export function LockedLeads({ organization }: Readonly<LockedLeadsProps>) {
  const { id, onboardingRequired } = organization;
  const { data: count, isError, refetch } = useLeadsWaiting(id);

  if (count === undefined) {
    return isError ? (
      <LoadErrorRetry message="We couldn't load your leads." onRetry={() => void refetch()} />
    ) : (
      <LeadsSkeleton />
    );
  }

  if (!onboardingRequired) {
    return (
      <AccessLockedNotice
        heading={lockedHeading(count)}
        reason="They open again once your subscription is active."
      />
    );
  }

  if (count === 0) {
    redirect(routes.onboardingOrganization(id));
  }

  return (
    <AccessLockedNotice
      heading={lockedHeading(count)}
      reason="Subscribe to see who they are and what to write to them."
    >
      <Button className="mt-5" href={routes.onboardingOrganization(id)}>
        Finish setup
      </Button>
    </AccessLockedNotice>
  );
}
