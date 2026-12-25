"use client";

import { queryKeys } from "@huglead/shared/constants";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useOrganizationBilling } from "../../../../hooks/useOrganizationBilling";
import { hasLiveSubscription, useOrganizationPlan } from "../../../../hooks/useOrganizationPlan";
import { useOrganizationPlanActivationPending } from "../../../../hooks/useOrganizationPlanActivationPending";
import { useSession } from "../../../../hooks/useSession";
import { LoadErrorRetry } from "../../../LoadErrorRetry";
import { OrganizationPlanCard } from "./OrganizationPlanCard";
import { OrganizationPlanCardSkeleton } from "./OrganizationPlanCardSkeleton";
import { getSubscriptionState } from "./plan.util";

interface OrganizationPlanSectionProps {
  organizationId: string;
}

export function OrganizationPlanSection({
  organizationId,
}: Readonly<OrganizationPlanSectionProps>) {
  const queryClient = useQueryClient();
  const session = useSession();
  const userId = session.data?.user.id ?? null;

  const {
    clear: clearActivationPending,
    isPending: activationPending,
    pollPace: activationPollPace,
    start: startActivationPending,
    timedOut: activationTimedOut,
  } = useOrganizationPlanActivationPending(organizationId);

  const plan = useOrganizationPlan(organizationId, { activationPollPace });
  const billing = useOrganizationBilling(organizationId);
  const subscribed = plan.data !== undefined && hasLiveSubscription(plan.data);

  useEffect(() => {
    if (!activationPending || !subscribed || userId === null) {
      return;
    }

    clearActivationPending();
    void queryClient.invalidateQueries({ queryKey: queryKeys.organizations(userId) });
  }, [activationPending, clearActivationPending, queryClient, subscribed, userId]);

  if (plan.isPending || billing.isPending) {
    return <OrganizationPlanCardSkeleton />;
  }

  if (plan.data === undefined) {
    return (
      <LoadErrorRetry
        message="We couldn't load your subscription."
        onRetry={() => void plan.refetch()}
      />
    );
  }

  const state = getSubscriptionState(plan.data, activationPending);
  const missingAddress = billing.data !== undefined && billing.data.address === null;

  return (
    <OrganizationPlanCard
      activationTimedOut={activationTimedOut}
      canManage={plan.data.canManage}
      missingAddress={missingAddress}
      onActivationPending={startActivationPending}
      periodEnd={plan.data.currentPeriodEnd}
      state={state}
      organizationId={organizationId}
    />
  );
}
