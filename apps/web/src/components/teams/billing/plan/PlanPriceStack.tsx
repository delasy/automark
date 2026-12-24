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
import { PLAN_BOX_PRICE_CLASS } from "./plan-card-styles";

interface PlanPriceProps {
  interval: BillingInterval;
  plan: TeamPlanKey | null;
  price: TeamPlanPriceDto | null;
}

interface PlanCardPriceProps extends PlanPriceProps {
  className?: string;
}

export function PlanPriceStack({ interval, plan, price }: Readonly<PlanPriceProps>) {
  return (
    <div className={PLAN_BOX_PRICE_CLASS}>
      <span className="text-title font-semibold text-fg">
        {formatPlanCyclePrice(plan, price, interval)}
      </span>
      <span className="text-sm/5 text-fg-muted max-sm:hidden">
        {formatPlanCyclePriceUnit(plan, price)}
      </span>
    </div>
  );
}

export function PlanCardPrice({ className, interval, plan, price }: Readonly<PlanCardPriceProps>) {
  const unit = formatPlanCyclePriceUnit(plan, price);

  if (price === null) {
    return (
      <span
        className={cn(
          "text-sm/7.25 font-medium text-fg-muted md:text-lead-sm/10.5 md:text-fg-soft",
          className,
        )}
      >
        {unit}
      </span>
    );
  }

  return (
    <div className={cn("flex flex-col items-end md:items-start", className)}>
      <span
        className={cn(
          "flex items-baseline gap-0.75 text-heading-24 font-semibold tracking-heading text-fg",
          "md:text-heading-38 md:tracking-hero",
        )}
      >
        {formatPlanPrice(plan, price)}
        <span className="text-sm font-normal tracking-body text-fg-muted md:text-card">
          {planIntervalSuffixes[interval]}
        </span>
      </span>
      <span className="mt-0.5 text-sm/5 text-fg-muted max-md:hidden">{unit}</span>
    </div>
  );
}
