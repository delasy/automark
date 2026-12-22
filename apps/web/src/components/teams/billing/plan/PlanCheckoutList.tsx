"use client";

import type { BillingInterval, PlanUsage, SelfServeTeamPlanKey } from "@automark/shared/constants";
import type { SelfServePlanPricesDto } from "@automark/shared/dtos";
import { cn } from "@automark/ui";
import { PlanCheckoutRow } from "./PlanCheckoutRow";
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
    <div className="@container">
      <ul
        aria-label="Plans"
        className={cn(
          "overlay-ring relative isolate grid divide-y divide-border overflow-hidden rounded-card",
          "bg-bg-elevated after:inset-ring-border @md:grid-cols-[minmax(0,1fr)_auto_auto]",
          "@md:gap-x-3",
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
    </div>
  );
}
