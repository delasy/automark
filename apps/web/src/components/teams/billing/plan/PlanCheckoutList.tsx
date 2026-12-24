"use client";

import type { BillingInterval, PlanUsage, SelfServeTeamPlanKey } from "@huglead/shared/constants";
import type { SelfServePlanPricesDto } from "@huglead/shared/dtos";
import { cn } from "@huglead/ui";
import { PlanCheckoutRow } from "./PlanCheckoutRow";
import { PlanEnterpriseRow } from "./PlanEnterpriseRow";
import { PLAN_BOX_CLASS } from "./plan-card-styles";
import { getPlanCheckoutRows } from "./plan.util";

interface PlanCheckoutListProps {
  busyPlan: SelfServeTeamPlanKey | null;
  disabled: boolean;
  interval: BillingInterval;
  onSelect: (plan: SelfServeTeamPlanKey) => void;
  plans: ReadonlyArray<SelfServeTeamPlanKey>;
  prices: SelfServePlanPricesDto;
  selectedPlan: SelfServeTeamPlanKey | null;
  selectionLabel: string;
  usage: PlanUsage;
}

export function PlanCheckoutList({
  busyPlan,
  disabled,
  interval,
  onSelect,
  plans,
  prices,
  selectedPlan,
  selectionLabel,
  usage,
}: Readonly<PlanCheckoutListProps>) {
  if (plans.length === 0) {
    return null;
  }

  const rows = getPlanCheckoutRows(plans, prices, interval, usage);

  return (
    <div className={PLAN_BOX_CLASS}>
      <ul
        aria-label="Plans"
        className={cn(
          "isolate grid divide-y divide-border",
          "sm:grid-cols-[minmax(0,1fr)_auto_minmax(7.75rem,auto)] sm:gap-x-3.5",
        )}
      >
        {rows.map((row) => (
          <PlanCheckoutRow
            busy={busyPlan === row.plan}
            disabled={disabled || !row.buyable}
            hint={row.hint}
            interval={interval}
            key={row.plan}
            onSelect={onSelect}
            plan={row.plan}
            price={row.price}
            primary={row.primary}
            recommended={row.recommended}
            selected={row.plan === selectedPlan}
            selectionLabel={selectionLabel}
          />
        ))}
      </ul>

      <PlanEnterpriseRow variant="flat" />
    </div>
  );
}
