"use client";

import { CancelSubscriptionAction } from "./CancelSubscriptionAction";
import { KeepSubscriptionAction } from "./KeepSubscriptionAction";
import type { SubscriptionState } from "./plan.util";
import { PlanPaymentMethodControl } from "./PlanPaymentMethodControl";
import { SubscribeAction } from "./SubscribeAction";

interface TeamPlanActionsProps {
  missingAddress: boolean;
  onActivationPending: () => void;
  periodEnd: string | null;
  state: SubscriptionState;
  teamId: string;
}

export function TeamPlanActions({
  missingAddress,
  onActivationPending,
  periodEnd,
  state,
  teamId,
}: Readonly<TeamPlanActionsProps>) {
  const ending = state.kind === "canceling" || (state.kind === "overdue" && state.endsAt !== null);

  switch (state.kind) {
    case "active":
    case "canceling":
    case "overdue":
      return (
        <>
          <PlanPaymentMethodControl teamId={teamId} />
          {ending ? <KeepSubscriptionAction teamId={teamId} /> : null}
          <CancelSubscriptionAction canCancel={!ending} periodEnd={periodEnd} teamId={teamId} />
        </>
      );
    case "ended":
    case "none":
      return (
        <SubscribeAction
          disabled={missingAddress}
          onActivationPending={onActivationPending}
          teamId={teamId}
        />
      );
    case "confirming":
    case "paused":
      return null;
  }
}
