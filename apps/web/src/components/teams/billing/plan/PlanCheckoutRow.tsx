"use client";

import type { BillingInterval, SelfServeTeamPlanKey } from "@automark/shared/constants";
import { planCapResources, planLabels, planLimits } from "@automark/shared/constants";
import type { TeamPlanPriceDto } from "@automark/shared/dtos";
import { Chip, cn, Text } from "@automark/ui";
import {
  formatPlanCyclePrice,
  priceUnavailableLabel,
  recommendedPlanBadge,
} from "../../../../lib/plan-display.util";
import { formatPlanCapOrUnlimited } from "../../../../lib/plan-limit.util";
import { MetaLine, type MetaItem } from "../../../MetaLine";
import { PlanCardAction } from "./PlanCardAction";

function capItems(plan: SelfServeTeamPlanKey): ReadonlyArray<MetaItem> {
  return planCapResources.map((resource) => ({
    content: formatPlanCapOrUnlimited(resource, planLimits[plan][resource]),
    key: resource,
  }));
}

interface PlanCheckoutRowProps {
  busy: boolean;
  disabled: boolean;
  hint: string | null;
  interval: BillingInterval;
  onSelect: (plan: SelfServeTeamPlanKey) => void;
  plan: SelfServeTeamPlanKey;
  price: TeamPlanPriceDto | null;
  primary: boolean;
  recommended: boolean;
  selected: boolean;
  selectionLabel: string;
}

export function PlanCheckoutRow({
  busy,
  disabled,
  hint,
  interval,
  onSelect,
  plan,
  price,
  primary,
  recommended,
  selected,
  selectionLabel,
}: Readonly<PlanCheckoutRowProps>) {
  return (
    <li
      className={cn(
        "flex flex-col gap-y-3 p-4 surface-transition duration-150 ease-quick",
        "first:rounded-t-card last:rounded-b-card",
        "@md:col-span-3 @md:grid @md:grid-cols-subgrid @md:items-center",
        selected
          ? cn(
              "overlay-ring relative z-10 bg-accent-tint after:inset-ring-accent-line",
              "not-first:after:-top-px not-last:after:-bottom-px",
            )
          : null,
      )}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-medium text-fg">{planLabels[plan]}</span>
          {recommended ? <Chip color="accent">{recommendedPlanBadge}</Chip> : null}
        </div>

        <MetaLine items={capItems(plan)} variant="wrap" />

        {hint === null ? null : <Text className="text-xs text-fg-muted">{hint}</Text>}
      </div>

      <div className="flex items-center justify-between gap-3 @md:contents">
        <span
          className={cn(
            "text-sm tabular-nums @md:text-right",
            price === null ? "text-fg-muted @md:w-min @md:justify-self-end" : "font-mono text-fg",
          )}
        >
          {price === null ? priceUnavailableLabel : formatPlanCyclePrice(plan, price, interval)}
        </span>

        <PlanCardAction
          busy={busy}
          className="w-auto @md:w-full"
          currentPlan={null}
          disabled={disabled}
          emphasis={primary ? "accent" : "quiet"}
          onSelect={onSelect}
          plan={plan}
          selectionLabel={selectionLabel}
        />
      </div>
    </li>
  );
}
