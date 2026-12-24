"use client";

import type { BillingInterval, SelfServeTeamPlanKey } from "@huglead/shared/constants";
import { planCapResources, planLabels, planLimits } from "@huglead/shared/constants";
import type { TeamPlanPriceDto } from "@huglead/shared/dtos";
import { Chip, cn, Text } from "@huglead/ui";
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
        "flex flex-col gap-y-3 px-4 py-3.5 surface-transition duration-150 ease-quick",
        "sm:col-span-3 sm:grid sm:grid-cols-subgrid sm:items-center sm:px-5 sm:py-4",
        selected
          ? cn(
              "overlay-ring relative z-10 bg-accent-wash after:inset-ring-accent-line",
              "not-first:after:-top-px first:rounded-t-card",
            )
          : null,
      )}
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-x-2.25 gap-y-1">
          <span className="text-prose/5.5 font-semibold tracking-snug text-fg">
            {planLabels[plan]}
          </span>
          {recommended ? <Chip color="accent">{recommendedPlanBadge}</Chip> : null}
        </div>

        <MetaLine items={capItems(plan)} />

        {hint === null ? null : (
          <Text className="text-dense/4.75 text-pretty text-fg-muted">{hint}</Text>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 sm:contents">
        <span
          className={cn(
            "tabular-nums sm:text-right",
            price === null
              ? "text-sm/5 text-fg-muted sm:w-min sm:justify-self-end"
              : "text-base/6 font-semibold text-fg",
          )}
        >
          {price === null ? priceUnavailableLabel : formatPlanCyclePrice(plan, price, interval)}
        </span>

        <PlanCardAction
          busy={busy}
          className="w-auto max-sm:min-w-26 sm:w-full"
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
