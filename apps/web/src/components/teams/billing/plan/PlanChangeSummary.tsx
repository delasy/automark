"use client";

import type { BillingInterval, SelfServeTeamPlanKey, TeamPlanKey } from "@huglead/shared/constants";
import { planLabels } from "@huglead/shared/constants";
import type { TeamPlanPriceDto } from "@huglead/shared/dtos";
import { formatPlanCyclePrice } from "../../../../lib/plan-display.util";
import { SummaryList } from "../../SummaryList";

interface PlanChangeSummaryProps {
  currentPlan: TeamPlanKey;
  interval: BillingInterval;
  price: TeamPlanPriceDto | null;
  target: SelfServeTeamPlanKey;
}

export function PlanChangeSummary({
  currentPlan,
  interval,
  price,
  target,
}: Readonly<PlanChangeSummaryProps>) {
  return (
    <SummaryList
      className="rounded-md bg-bg-elevated p-4 inset-ring inset-ring-border"
      rows={[
        { label: "Current plan", value: planLabels[currentPlan] },
        { label: "New plan", value: planLabels[target] },
      ]}
      total={{ label: "Flat team price", value: formatPlanCyclePrice(target, price, interval) }}
    />
  );
}
