"use client";

import { planLabels, planLimits, time } from "@automark/shared/constants";
import type { TeamPlanDto } from "@automark/shared/dtos";
import { Chip } from "@automark/ui";
import type { ReactNode } from "react";
import { useNowTick } from "../../../../hooks/useNowTick";
import { formatMemberCount, planStatusLabels } from "../../../../lib/plan-display.util";
import { HumanDate } from "../../../HumanDate";
import { MetaLine, type MetaItem } from "../../../MetaLine";
import { PlanPriceStack } from "./PlanPriceStack";
import { PLAN_CARD_CLASS } from "./plan-card-styles";
import { resolvePlanPrice } from "./plan.util";

interface CurrentPlanSummaryProps {
  actions?: ReactNode;
  children?: ReactNode;
  plan: TeamPlanDto;
}

function formatRemaining(end: string, now: number): string {
  const remainingMs = Math.max(0, new Date(end).getTime() - now);
  const remainingHours = Math.ceil(remainingMs / time.ONE_HOUR);

  if (remainingMs < time.ONE_DAY) {
    return `${remainingHours} ${remainingHours === 1 ? "hour" : "hours"} left`;
  }

  const remainingDays = Math.ceil(remainingHours / 24);
  return `${remainingDays} ${remainingDays === 1 ? "day" : "days"} left`;
}

function formatMembers(plan: TeamPlanDto): string {
  return formatMemberCount(
    plan.memberCount,
    plan.plan === null ? null : planLimits[plan.plan].members,
  );
}

function periodLabel(plan: TeamPlanDto): string {
  if (plan.pendingChange?.cancel === true) {
    return "Access ends on";
  }

  if (plan.status === "trialing") {
    return "Trial ends";
  }

  return plan.status === "canceled" ? "Last period ended" : "Renews";
}

function buildMetaItems(plan: TeamPlanDto, now: number): ReadonlyArray<MetaItem> {
  const periodEnd = plan.currentPeriodEnd;

  return [
    periodEnd === null
      ? null
      : {
          content: (
            <span>
              {periodLabel(plan)} <HumanDate format="calendar" value={periodEnd} />
            </span>
          ),
          key: "period",
        },
    plan.status === "trialing" && periodEnd !== null && now !== 0
      ? { content: formatRemaining(periodEnd, now), key: "remaining" }
      : null,
    { content: formatMembers(plan), key: "members" },
  ].filter((item) => item !== null);
}

export function CurrentPlanSummary({ actions, children, plan }: Readonly<CurrentPlanSummaryProps>) {
  const now = useNowTick();
  const interval = plan.billingInterval ?? "month";
  const price = plan.plan === null ? null : resolvePlanPrice(plan.plan, plan.prices, interval);
  const planLabel = plan.plan === null ? "No plan selected" : planLabels[plan.plan];

  return (
    <div className={PLAN_CARD_CLASS}>
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-medium text-fg">{planLabel}</span>

              {plan.status === null ? null : (
                <Chip color={plan.status === "active" ? "accent" : "neutral"}>
                  {planStatusLabels[plan.status]}
                </Chip>
              )}
            </div>

            <MetaLine items={buildMetaItems(plan, now)} variant="wrap" />
          </div>

          <PlanPriceStack align="end" interval={interval} plan={plan.plan} price={price} />
        </div>

        {actions === undefined ? null : (
          <div className="flex flex-wrap justify-end gap-2 empty:hidden">{actions}</div>
        )}
      </div>

      {children}
    </div>
  );
}
