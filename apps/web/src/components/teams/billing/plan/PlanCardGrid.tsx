"use client";

import type {
  BillingInterval,
  PlanUsage,
  SelfServeTeamPlanKey,
  TeamPlanKey,
} from "@automark/shared/constants";
import { selfServePlanKeys } from "@automark/shared/constants";
import type { SelfServePlanPricesDto } from "@automark/shared/dtos";
import { recommendedPlan } from "../../../../lib/plan-display.util";
import { PlanCard } from "./PlanCard";
import { PlanCardAction, type PlanCardActionEmphasis } from "./PlanCardAction";
import {
  getPlanChangeNote,
  getPlanFitHint,
  type PlanChangeTiming,
  type PlanCheckoutOffer,
  resolveSelfServePlanPrice,
} from "./plan.util";

type PlanCardGridEmphasis = PlanCardActionEmphasis | "recommended";

function resolveEmphasis(
  emphasis: PlanCardGridEmphasis,
  plan: SelfServeTeamPlanKey,
): PlanCardActionEmphasis {
  if (emphasis !== "recommended") {
    return emphasis;
  }

  return plan === recommendedPlan ? "accent" : "quiet";
}

interface PlanCardGridProps {
  actionEmphasis?: PlanCardGridEmphasis;
  busyLabel?: string;
  busyPlan: TeamPlanKey | null;
  changeTiming?: PlanChangeTiming;
  currentPlan: TeamPlanKey | null;
  disabled: boolean;
  interval: BillingInterval;
  mutedPriceSuffix?: boolean;
  offer: PlanCheckoutOffer | null;
  onSelect: (plan: SelfServeTeamPlanKey) => void;
  prices: SelfServePlanPricesDto;
  selectedPlan: TeamPlanKey | null;
  selectionLabel?: string;
  usage: PlanUsage;
}

interface PlanHintInput {
  changeTiming: PlanChangeTiming | undefined;
  currentPlan: TeamPlanKey | null;
  fitHint: string | null;
  plan: SelfServeTeamPlanKey;
}

function resolveHint({ changeTiming, currentPlan, fitHint, plan }: PlanHintInput): string | null {
  if (plan === currentPlan) {
    return null;
  }

  if (fitHint !== null || changeTiming === undefined || currentPlan === null) {
    return fitHint;
  }

  return getPlanChangeNote(currentPlan, plan, changeTiming);
}

export function PlanCardGrid({
  actionEmphasis = "accent",
  busyLabel,
  busyPlan,
  changeTiming,
  currentPlan,
  disabled,
  interval,
  mutedPriceSuffix,
  offer,
  onSelect,
  prices,
  selectedPlan,
  selectionLabel,
  usage,
}: Readonly<PlanCardGridProps>) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {selfServePlanKeys.map((plan) => {
        const fitHint = getPlanFitHint(plan, usage);
        const price = resolveSelfServePlanPrice(plan, prices, interval);

        return (
          <PlanCard
            action={
              <PlanCardAction
                busy={busyPlan === plan}
                busyLabel={busyLabel}
                currentPlan={currentPlan}
                disabled={disabled || fitHint !== null || price === null}
                emphasis={resolveEmphasis(actionEmphasis, plan)}
                onSelect={onSelect}
                plan={plan}
                selectionLabel={selectionLabel}
              />
            }
            current={currentPlan !== null && plan === currentPlan}
            hint={resolveHint({ changeTiming, currentPlan, fitHint, plan })}
            interval={interval}
            mutedPriceSuffix={mutedPriceSuffix}
            key={plan}
            offer={offer}
            plan={plan}
            price={price}
            selected={plan === selectedPlan}
          />
        );
      })}
    </div>
  );
}
