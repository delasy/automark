"use client";

import { CreditCardIcon } from "@heroicons/react/24/outline";
import { planLabels, routes } from "@huglead/shared/constants";
import type { TeamDto, TeamPlanDto } from "@huglead/shared/dtos";
import { Text } from "@huglead/ui";
import { hasLiveSubscription, useTeamPlan } from "../../../hooks/useTeamPlan";
import { formatPlanCyclePrice, planStatusLabels } from "../../../lib/plan-display.util";
import { HumanDateText } from "../../HumanDate";
import { periodLabel, resolvePlanPrice } from "../billing/plan/plan.util";
import { HomeCard, HomeCardFact, HomeCardFactSkeleton, HomeCardFailure } from "./HomeCard";

interface PlanSummaryProps {
  plan: TeamPlanDto;
}

function PlanPeriod({ plan }: Readonly<PlanSummaryProps>) {
  if (plan.status === "paused") {
    return planStatusLabels.paused;
  }

  return plan.currentPeriodEnd === null ? null : (
    <>
      {periodLabel(plan)} <HumanDateText format="calendar" value={plan.currentPeriodEnd} />
    </>
  );
}

function PlanSummary({ plan }: Readonly<PlanSummaryProps>) {
  if (plan.plan === null || !hasLiveSubscription(plan)) {
    return <HomeCardFact detail="Choose one on the billing page" value="No active plan" />;
  }

  const interval = plan.billingInterval ?? "month";
  const price = resolvePlanPrice(plan.plan, plan.prices, interval);

  return (
    <>
      <HomeCardFact detail={<PlanPeriod plan={plan} />} value={planLabels[plan.plan]} />

      {price === null ? null : (
        <Text className="mt-2.5 text-sm/5 text-fg-muted lg:mt-4.5">
          <span className="mr-0.5 text-row font-semibold text-fg">
            {formatPlanCyclePrice(plan.plan, price, interval)}
          </span>{" "}
          flat, per team
        </Text>
      )}
    </>
  );
}

interface HomePlanCardProps {
  team: TeamDto;
}

function PlanCardBody({ team }: Readonly<HomePlanCardProps>) {
  const { data: plan, isError } = useTeamPlan(team.id);

  if (plan !== undefined) {
    return <PlanSummary plan={plan} />;
  }

  if (isError) {
    return <HomeCardFailure>Couldn&apos;t load the plan.</HomeCardFailure>;
  }

  return (
    <>
      <HomeCardFactSkeleton />
      <div aria-hidden="true" className="mt-2.5 flex h-5 items-center lg:mt-4.5">
        <div className="skeleton h-3.5 w-32 rounded-chip" />
      </div>
    </>
  );
}

export function HomePlanCard({ team }: Readonly<HomePlanCardProps>) {
  return (
    <HomeCard
      href={routes.teamBilling(team.slug)}
      icon={CreditCardIcon}
      linkLabel="See billing"
      title="Plan"
    >
      <PlanCardBody team={team} />
    </HomeCard>
  );
}
