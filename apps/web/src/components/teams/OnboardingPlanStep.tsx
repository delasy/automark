"use client";

import {
  analyticsEvents,
  type BillingInterval,
  type SelfServeTeamPlanKey,
} from "@huglead/shared/constants";
import type { TeamPlanDto } from "@huglead/shared/dtos";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import { useSelectOnboardingPlan } from "../../hooks/useSelectOnboardingPlan";
import { captureAnalyticsEvent } from "../../lib/analytics";
import { Note } from "../Note";
import { BillingIntervalToggle } from "../plans/BillingIntervalToggle";
import {
  getPlanCheckoutOffer,
  getPlanSelectionErrorMessage,
  getPlanUsage,
  planOfferCopy,
} from "./billing/plan/plan.util";
import { PlanCardGrid } from "./billing/plan/PlanCardGrid";
import { PlanEnterpriseRow } from "./billing/plan/PlanEnterpriseRow";
import { OnboardingStepShell } from "./OnboardingStepShell";

interface OnboardingPlanStepProps {
  onBack: () => void;
  onSelected: () => void;
  plan: TeamPlanDto;
  teamId: string;
}

export function OnboardingPlanStep({
  onBack,
  onSelected,
  plan,
  teamId,
}: Readonly<OnboardingPlanStepProps>) {
  const selectPlan = useSelectOnboardingPlan();
  const [saving, setSaving] = useState<SelfServeTeamPlanKey | null>(null);
  const [billingInterval, setBillingInterval] = useState<BillingInterval>(
    plan.onboardingBillingInterval ?? "month",
  );
  const readOnly = !plan.canManage;
  const offer = getPlanCheckoutOffer(plan.trialEligible);
  const offerCopy = planOfferCopy[offer];

  useOnboardingStepViewed("plan", teamId);

  const handleSelect = useCallback(
    (selected: SelfServeTeamPlanKey) => {
      setSaving(selected);
      captureAnalyticsEvent(analyticsEvents.onboardingPlanSelected, {
        plan: selected,
        team_id: teamId,
      });

      selectPlan
        .mutateAsync({ interval: billingInterval, plan: selected, teamId })
        .then(() => {
          onSelected();
        })
        .catch((err: unknown) => {
          setSaving(null);
          toast.error(getPlanSelectionErrorMessage(err));
        });
    },
    [billingInterval, onSelected, selectPlan, teamId],
  );

  return (
    <OnboardingStepShell
      back={{ label: "Back to team details", onClick: onBack }}
      card={false}
      description={offerCopy.intro}
      heading="Choose a plan"
      width="plan"
    >
      {readOnly ? (
        <Note className="mb-4.5 sm:mx-auto sm:max-w-115" tone="accent">
          Only the team owner can choose the plan.
        </Note>
      ) : null}

      <div className="mb-4 flex justify-center md:mb-5.5">
        <BillingIntervalToggle
          disabled={saving !== null}
          onChange={setBillingInterval}
          size="md"
          value={billingInterval}
        />
      </div>

      <PlanCardGrid
        actionEmphasis="recommended"
        busyLabel="Saving…"
        busyPlan={saving}
        currentPlan={null}
        disabled={readOnly || saving !== null}
        interval={billingInterval}
        offer={offer}
        onSelect={handleSelect}
        prices={plan.prices}
        selectedPlan={
          plan.onboardingBillingInterval === billingInterval ? plan.onboardingPlan : null
        }
        selectionLabel={offerCopy.selectionLabel}
        usage={getPlanUsage(plan)}
      />

      <div className="mt-3 md:mt-3.5">
        <PlanEnterpriseRow />
      </div>
    </OnboardingStepShell>
  );
}
