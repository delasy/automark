"use client";

import type { BillingInterval, TeamPlanKey } from "@huglead/shared/constants";
import type { TeamPlanPriceDto } from "@huglead/shared/dtos";
import { cn } from "@huglead/ui";
import {
  formatPlanCyclePrice,
  formatPlanCyclePriceUnit,
  formatPlanPrice,
  planIntervalSuffixes,
} from "../../../../lib/plan-display.util";

type PlanPriceStackAlign = "end" | "start";

const ALIGN_CLASS: Readonly<Record<PlanPriceStackAlign, string>> = {
  end: cn("flex flex-col items-end gap-0.5"),
  start: cn("flex flex-col"),
};

interface PlanPriceStackProps {
  align: PlanPriceStackAlign;
  interval: BillingInterval;
  mutedSuffix?: boolean;
  plan: TeamPlanKey | null;
  price: TeamPlanPriceDto | null;
}

export function PlanPriceStack({
  align,
  interval,
  mutedSuffix = false,
  plan,
  price,
}: Readonly<PlanPriceStackProps>) {
  return (
    <div className={ALIGN_CLASS[align]}>
      {mutedSuffix && price !== null ? (
        <span className="text-2xl font-semibold text-fg">
          {formatPlanPrice(plan, price)}
          <span className="text-sm font-normal tracking-body text-fg-muted">
            {planIntervalSuffixes[interval]}
          </span>
        </span>
      ) : (
        <span className="text-2xl font-semibold text-fg">
          {formatPlanCyclePrice(plan, price, interval)}
        </span>
      )}
      <span className="text-dense text-fg-muted">{formatPlanCyclePriceUnit(plan, price)}</span>
    </div>
  );
}
