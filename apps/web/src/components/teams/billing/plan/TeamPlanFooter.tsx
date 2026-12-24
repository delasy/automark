"use client";

import { CancelSubscriptionAction } from "./CancelSubscriptionAction";
import { KeepSubscriptionAction } from "./KeepSubscriptionAction";
import { PLAN_CARD_FOOTER_CLASS } from "./plan-card.constant";
import type { SubscriptionState } from "./plan.util";
import { PlanPaymentMethodControl } from "./PlanPaymentMethodControl";

interface TeamPlanFooterProps {
  periodEnd: string | null;
  state: SubscriptionState;
  teamId: string;
}

export function TeamPlanFooter({ periodEnd, state, teamId }: Readonly<TeamPlanFooterProps>) {
  const overdue = state.kind === "overdue";
  const overdueEnding = overdue && state.endsAt !== null;

  return (
    <div className={PLAN_CARD_FOOTER_CLASS}>
      <PlanPaymentMethodControl primary={overdue} teamId={teamId} />
      {overdueEnding ? <KeepSubscriptionAction teamId={teamId} /> : null}
      <CancelSubscriptionAction
        canCancel={state.kind !== "canceling" && !overdueEnding}
        periodEnd={periodEnd}
        teamId={teamId}
      />
    </div>
  );
}
