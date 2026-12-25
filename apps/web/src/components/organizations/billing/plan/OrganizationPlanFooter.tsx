"use client";

import { CancelSubscriptionAction } from "./CancelSubscriptionAction";
import { KeepSubscriptionAction } from "./KeepSubscriptionAction";
import { PLAN_CARD_FOOTER_CLASS } from "./plan-card.constant";
import type { SubscriptionState } from "./plan.util";
import { PlanPaymentMethodControl } from "./PlanPaymentMethodControl";

interface OrganizationPlanFooterProps {
  organizationId: string;
  periodEnd: string | null;
  state: SubscriptionState;
}

export function OrganizationPlanFooter({
  periodEnd,
  state,
  organizationId,
}: Readonly<OrganizationPlanFooterProps>) {
  const overdue = state.kind === "overdue";
  const overdueEnding = overdue && state.endsAt !== null;

  return (
    <div className={PLAN_CARD_FOOTER_CLASS}>
      <PlanPaymentMethodControl primary={overdue} organizationId={organizationId} />
      {overdueEnding ? <KeepSubscriptionAction organizationId={organizationId} /> : null}
      <CancelSubscriptionAction
        canCancel={state.kind !== "canceling" && !overdueEnding}
        periodEnd={periodEnd}
        organizationId={organizationId}
      />
    </div>
  );
}
