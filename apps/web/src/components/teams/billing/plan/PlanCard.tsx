"use client";

import type { BillingInterval, TeamPlanKey } from "@automark/shared/constants";
import { planLabels } from "@automark/shared/constants";
import type { TeamPlanPriceDto } from "@automark/shared/dtos";
import { Chip, cn, Text } from "@automark/ui";
import type { ReactNode } from "react";
import { planFeatureRows } from "../../../../lib/plan-display.util";
import { PlanFeatureRows } from "../../../plans/PlanFeatureRows";
import { PlanPriceStack } from "./PlanPriceStack";
import { formatPlanOfferLine, type PlanCheckoutOffer } from "./plan.util";

interface PlanCardProps {
  action: ReactNode;
  current: boolean;
  hint: string | null;
  interval: BillingInterval;
  mutedPriceSuffix?: boolean;
  offer: PlanCheckoutOffer | null;
  plan: TeamPlanKey;
  price: TeamPlanPriceDto | null;
  selected: boolean;
}

export function PlanCard({
  action,
  current,
  hint,
  interval,
  mutedPriceSuffix = false,
  offer,
  plan,
  price,
  selected,
}: Readonly<PlanCardProps>) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-card p-4 inset-ring transition",
        selected ? "bg-accent-tint inset-ring-accent-line" : "bg-bg-elevated inset-ring-border",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-sm font-medium text-fg">{planLabels[plan]}</span>
        {current ? <Chip color="accent">current</Chip> : null}
      </div>

      <div className="flex flex-col gap-3">
        <PlanPriceStack
          align="start"
          interval={interval}
          mutedSuffix={mutedPriceSuffix}
          plan={plan}
          price={price}
        />

        {offer !== null && price !== null ? (
          <Text className="text-sm text-fg-muted">
            {formatPlanOfferLine(offer, plan, price, interval)}
          </Text>
        ) : null}
      </div>

      <PlanFeatureRows className="gap-1.5 pt-3" rows={planFeatureRows(plan)} />

      <div className="mt-auto flex flex-col gap-1.5">
        {action}
        {hint === null ? null : <Text className="text-xs text-fg-muted">{hint}</Text>}
      </div>
    </div>
  );
}
