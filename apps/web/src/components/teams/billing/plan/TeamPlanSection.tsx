"use client";

import { queryKeys } from "@huglead/shared/constants";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useSession } from "../../../../hooks/useSession";
import { useTeamBilling } from "../../../../hooks/useTeamBilling";
import { hasLiveSubscription, useTeamPlan } from "../../../../hooks/useTeamPlan";
import { useTeamPlanActivationPending } from "../../../../hooks/useTeamPlanActivationPending";
import { LoadErrorRetry } from "../../../LoadErrorRetry";
import { getSubscriptionState } from "./plan.util";
import { TeamPlanActions } from "./TeamPlanActions";
import { TeamPlanCard } from "./TeamPlanCard";
import { TeamPlanCardSkeleton } from "./TeamPlanCardSkeleton";

interface TeamPlanSectionProps {
  teamId: string;
}

export function TeamPlanSection({ teamId }: Readonly<TeamPlanSectionProps>) {
  const queryClient = useQueryClient();
  const session = useSession();
  const userId = session.data?.user.id ?? null;

  const {
    clear: clearActivationPending,
    isPending: activationPending,
    pollPace: activationPollPace,
    start: startActivationPending,
    timedOut: activationTimedOut,
  } = useTeamPlanActivationPending(teamId);

  const plan = useTeamPlan(teamId, { activationPollPace });
  const billing = useTeamBilling(teamId);
  const subscribed = plan.data !== undefined && hasLiveSubscription(plan.data);

  useEffect(() => {
    if (!activationPending || !subscribed || userId === null) {
      return;
    }

    clearActivationPending();
    void queryClient.invalidateQueries({ queryKey: queryKeys.teams(userId) });
  }, [activationPending, clearActivationPending, queryClient, subscribed, userId]);

  if (plan.isPending || billing.isPending) {
    return <TeamPlanCardSkeleton />;
  }

  if (plan.data === undefined) {
    return (
      <LoadErrorRetry
        message="We couldn't load your subscription."
        onRetry={() => void plan.refetch()}
        retrying={plan.isFetching}
      />
    );
  }

  const state = getSubscriptionState(plan.data, activationPending);
  const missingAddress = billing.data !== undefined && billing.data.address === null;

  return (
    <TeamPlanCard
      actions={
        plan.data.canManage ? (
          <TeamPlanActions
            missingAddress={missingAddress}
            onActivationPending={startActivationPending}
            periodEnd={plan.data.currentPeriodEnd}
            state={state}
            teamId={teamId}
          />
        ) : null
      }
      activationTimedOut={activationTimedOut}
      canManage={plan.data.canManage}
      missingAddress={missingAddress}
      state={state}
    />
  );
}
