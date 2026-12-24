"use client";

import type {
  BillingInterval,
  PlanUsage,
  SelfServeTeamPlanKey,
  TeamPlanKey,
} from "@huglead/shared/constants";
import { selfServePlanKeys } from "@huglead/shared/constants";
import type { SelfServePlanPricesDto } from "@huglead/shared/dtos";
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
  highlighted: boolean,
): PlanCardActionEmphasis {
  if (emphasis !== "recommended") {
    return emphasis;
  }

  return highlighted ? "accent" : "quiet";
}

interface PlanCardGridProps {
  actionEmphasis?: PlanCardGridEmphasis;
  busyLabel?: string;
  busyPlan: TeamPlanKey | null;
  changeTiming?: PlanChangeTiming;
  currentPlan: TeamPlanKey | null;
  disabled: boolean;
  interval: BillingInterval;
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
  offer,
  onSelect,
  prices,
  selectedPlan,
  selectionLabel,
  usage,
}: Readonly<PlanCardGridProps>) {
  const recommends = actionEmphasis === "recommended";
  const highlightedPlan = selectedPlan ?? (recommends ? recommendedPlan : null);

  return (
    <div className="grid w-full gap-3 md:grid-cols-3 md:gap-x-3.5 md:gap-y-0">
      {selfServePlanKeys.map((plan) => {
        const fitHint = getPlanFitHint(plan, usage);
        const price = resolveSelfServePlanPrice(plan, prices, interval);
        const current = plan === currentPlan;
        const highlighted = plan === highlightedPlan;

        return (
          <PlanCard
            action={
              <PlanCardAction
                busy={busyPlan === plan}
                busyLabel={busyLabel}
                currentPlan={currentPlan}
                disabled={disabled || fitHint !== null || price === null}
                emphasis={resolveEmphasis(actionEmphasis, highlighted)}
                onSelect={onSelect}
                plan={plan}
                selectionLabel={selectionLabel}
              />
            }
            current={current}
            highlighted={highlighted || current}
            hint={resolveHint({ changeTiming, currentPlan, fitHint, plan })}
            interval={interval}
            key={plan}
            offer={offer}
            plan={plan}
            price={price}
            recommended={recommends && plan === recommendedPlan}
          />
        );
      })}
    </div>
  );
}
