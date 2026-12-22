"use client";

import { queryKeys, type TeamPlanKey } from "@automark/shared/constants";
import type { TeamPlanDto } from "@automark/shared/dtos";
import { Text } from "@automark/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useSession } from "../../../../hooks/useSession";
import { useTeamBilling } from "../../../../hooks/useTeamBilling";
import { hasLiveSubscription, useTeamPlan } from "../../../../hooks/useTeamPlan";
import { useTeamPlanActivationPending } from "../../../../hooks/useTeamPlanActivationPending";
import { CurrentPlanSummarySkeleton } from "./CurrentPlanSummarySkeleton";
import { TeamPlanCheckout } from "./TeamPlanCheckout";
import { TeamPlanSubscribed } from "./TeamPlanSubscribed";

interface TeamPlanSectionProps {
  teamId: string;
}

function getSubscribedPlanKey(plan: TeamPlanDto | undefined): TeamPlanKey | null {
  if (plan === undefined || plan.plan === null) {
    return null;
  }

  return hasLiveSubscription(plan) ? plan.plan : null;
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
  const subscribedPlanKey = getSubscribedPlanKey(plan.data);

  useEffect(() => {
    if (!activationPending || subscribedPlanKey === null || userId === null) {
      return;
    }

    clearActivationPending();
    void queryClient.invalidateQueries({ queryKey: queryKeys.teams(userId) });
  }, [activationPending, clearActivationPending, queryClient, subscribedPlanKey, userId]);

  if (plan.isPending || billing.isPending) {
    return <CurrentPlanSummarySkeleton />;
  }

  if (plan.data === undefined) {
    return (
      <div className="rounded-md py-12 text-center inset-ring inset-ring-border">
        <Text className="text-fg-muted">
          We couldn&apos;t load the plan for this team. Try refreshing the page.
        </Text>
      </div>
    );
  }

  if (subscribedPlanKey !== null) {
    return <TeamPlanSubscribed plan={plan.data} planKey={subscribedPlanKey} teamId={teamId} />;
  }

  return (
    <TeamPlanCheckout
      activationPending={activationPending}
      activationTimedOut={activationTimedOut}
      billing={billing.data}
      onActivationPending={startActivationPending}
      plan={plan.data}
      teamId={teamId}
    />
  );
}
