"use client";

import { planLabels, planLimits, time } from "@huglead/shared/constants";
import type { TeamPlanDto, TeamPlanStatusDto } from "@huglead/shared/dtos";
import { Chip } from "@huglead/ui";
import type { ComponentProps, ReactNode } from "react";
import { useNowTick } from "../../../../hooks/useNowTick";
import { formatMemberCount, planStatusLabels } from "../../../../lib/plan-display.util";
import { HumanDate } from "../../../HumanDate";
import { MetaLine, type MetaItem } from "../../../MetaLine";
import { PlanPriceStack } from "./PlanPriceStack";
import { PlanUsageBar } from "./PlanUsageBar";
import {
  PLAN_BOX_ACTIONS_CLASS,
  PLAN_BOX_BODY_CLASS,
  PLAN_BOX_CLASS,
  PLAN_BOX_HEAD_CLASS,
  PLAN_BOX_META_CLASS,
} from "./plan-card-styles";
import { periodLabel, resolvePlanPrice } from "./plan.util";

const STATUS_CHIP_COLORS = {
  active: "success",
  canceled: "neutral",
  past_due: "warning",
  paused: "warning",
  trialing: "accent",
} as const satisfies Record<TeamPlanStatusDto, ComponentProps<typeof Chip>["color"]>;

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

function memberCap(plan: TeamPlanDto): number | null {
  return plan.plan === null ? null : planLimits[plan.plan].members;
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
    { content: formatMemberCount(plan.memberCount, memberCap(plan)), key: "members" },
  ].filter((item) => item !== null);
}

export function CurrentPlanSummary({ actions, children, plan }: Readonly<CurrentPlanSummaryProps>) {
  const now = useNowTick();
  const interval = plan.billingInterval ?? "month";
  const price = plan.plan === null ? null : resolvePlanPrice(plan.plan, plan.prices, interval);
  const planLabel = plan.plan === null ? "No plan selected" : planLabels[plan.plan];
  const cap = memberCap(plan);

  return (
    <div className={PLAN_BOX_CLASS}>
      <div className={PLAN_BOX_BODY_CLASS}>
        <div className={PLAN_BOX_HEAD_CLASS}>
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="text-title font-semibold text-fg">{planLabel}</span>

            {plan.status === null ? null : (
              <Chip color={STATUS_CHIP_COLORS[plan.status]}>{planStatusLabels[plan.status]}</Chip>
            )}
          </div>

          <PlanPriceStack interval={interval} plan={plan.plan} price={price} />

          <MetaLine className={PLAN_BOX_META_CLASS} items={buildMetaItems(plan, now)} />
        </div>

        {cap === null ? null : <PlanUsageBar cap={cap} count={plan.memberCount} />}

        {actions === undefined ? null : <div className={PLAN_BOX_ACTIONS_CLASS}>{actions}</div>}
      </div>

      {children}
    </div>
  );
}
