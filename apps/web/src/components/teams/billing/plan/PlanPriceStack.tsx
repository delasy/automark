"use client";

import type { BillingInterval, TeamPlanKey } from "@automark/shared/constants";
import type { TeamPlanPriceDto } from "@automark/shared/dtos";
import { cn } from "@automark/ui";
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
        <span className="font-display text-2xl tracking-[-0.02em] text-fg">
          {formatPlanPrice(plan, price)}
          <span className="font-sans text-sm font-normal tracking-normal text-fg-muted">
            {planIntervalSuffixes[interval]}
          </span>
        </span>
      ) : (
        <span className="font-display text-2xl tracking-[-0.02em] text-fg">
          {formatPlanCyclePrice(plan, price, interval)}
        </span>
      )}
      <span className="font-mono text-xs text-fg-muted">
        {formatPlanCyclePriceUnit(plan, price)}
      </span>
    </div>
  );
}
