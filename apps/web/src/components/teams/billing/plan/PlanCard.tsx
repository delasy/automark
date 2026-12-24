"use client";

import type { BillingInterval, TeamPlanKey } from "@huglead/shared/constants";
import { planLabels } from "@huglead/shared/constants";
import type { TeamPlanPriceDto } from "@huglead/shared/dtos";
import { Chip, cn, Text } from "@huglead/ui";
import type { ReactNode } from "react";
import { planFeatureRows, recommendedPlanBadge } from "../../../../lib/plan-display.util";
import { PlanFeatureRows } from "../../../plans/PlanFeatureRows";
import { PlanCardPrice } from "./PlanPriceStack";
import { formatPlanOfferLine, type PlanCheckoutOffer } from "./plan.util";

interface PlanCardProps {
  action: ReactNode;
  current: boolean;
  highlighted: boolean;
  hint: string | null;
  interval: BillingInterval;
  offer: PlanCheckoutOffer | null;
  plan: TeamPlanKey;
  price: TeamPlanPriceDto | null;
  recommended: boolean;
}

export function PlanCard({
  action,
  current,
  highlighted,
  hint,
  interval,
  offer,
  plan,
  price,
  recommended,
}: Readonly<PlanCardProps>) {
  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto] content-start gap-x-3 rounded-dialog bg-bg p-4.5",
        "transition-shadow duration-150 ease-quick",
        "md:row-span-5 md:grid-cols-1 md:grid-rows-subgrid md:p-6",
        highlighted ? "shadow-selected" : "shadow-panel",
      )}
    >
      <div className="flex min-h-6 items-center gap-2 self-center md:justify-between">
        <span className="text-lead-sm/6 font-semibold tracking-snug text-fg">
          {planLabels[plan]}
        </span>
        {current ? (
          <Chip color="accent">Current</Chip>
        ) : recommended ? (
          <Chip color="accent">{recommendedPlanBadge}</Chip>
        ) : null}
      </div>

      <PlanCardPrice className="md:mt-3.5" interval={interval} plan={plan} price={price} />

      {offer !== null && price !== null ? (
        <Text className="col-span-full mt-1 text-fg-muted md:row-start-3 md:mt-3 md:text-fg-soft">
          {formatPlanOfferLine(offer, plan, price, interval)}
        </Text>
      ) : null}

      <PlanFeatureRows
        className={cn(
          "col-span-full mt-1 md:row-start-4 md:my-4.5 md:border-y md:border-border md:py-2.75",
        )}
        rows={planFeatureRows(plan)}
      />

      <div className="col-span-full flex flex-col gap-2.5 max-md:mt-3.5 md:row-start-5">
        {action}
        {hint === null ? null : (
          <Text className="text-dense/4.75 text-pretty text-fg-muted">{hint}</Text>
        )}
      </div>
    </div>
  );
}
