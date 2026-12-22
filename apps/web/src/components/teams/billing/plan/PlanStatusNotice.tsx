"use client";

import { emails } from "@automark/shared/constants";
import type { TeamPlanStatusDto } from "@automark/shared/dtos";
import { Link } from "@automark/ui";
import { PlanNotice } from "./PlanNotice";

const SUPPORT_HREF = `mailto:${emails.support}`;

interface PlanStatusNoticeProps {
  status: TeamPlanStatusDto | null;
}

export function PlanStatusNotice({ status }: Readonly<PlanStatusNoticeProps>) {
  if (status === "past_due") {
    return (
      <PlanNotice tone="danger">
        The last renewal charge failed and is being retried. Update the payment method to resolve
        it. Access stays normal during the retries; if they all fail, the subscription is canceled
        and team access becomes restricted.
      </PlanNotice>
    );
  }

  if (status === "paused") {
    return (
      <PlanNotice tone="danger">
        This subscription is paused and team access is restricted. Neither the plan nor the payment
        method can be changed while it is paused. Email{" "}
        <Link className="underline underline-offset-2 hover:text-fg" href={SUPPORT_HREF}>
          {emails.support}
        </Link>{" "}
        to have it resumed.
      </PlanNotice>
    );
  }

  return null;
}
