"use client";

import type { BillingInterval, SelfServeTeamPlanKey } from "@automark/shared/constants";
import type { TeamPlanDto } from "@automark/shared/dtos";
import { Button } from "@automark/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import { useInvalidateTeamPlan, useTeamPlanCheckout } from "../../hooks/useTeamPlanCheckout";
import {
  getPlanCheckoutErrorMessage,
  getPlanCheckoutOffer,
  getPlanUsage,
} from "./billing/plan/plan.util";
import { PlanCheckoutPanel } from "./billing/plan/PlanCheckoutPanel";
import { PlanNotice } from "./billing/plan/PlanNotice";
import { OnboardingStepLoader } from "./OnboardingStepLoader";
import { OnboardingStepShell } from "./OnboardingStepShell";

const CARD_PRIVACY = "Card details go directly to our payment processor and never reach Automark.";

interface OnboardingPaymentStepProps {
  activationPending: boolean;
  activationTimedOut: boolean;
  onActivationPending: () => void;
  onBack: () => void;
  plan: TeamPlanDto;
  selectedInterval: BillingInterval;
  selectedPlan: SelfServeTeamPlanKey;
  teamId: string;
}

export function OnboardingPaymentStep({
  activationPending,
  activationTimedOut,
  onActivationPending,
  onBack,
  plan,
  selectedInterval,
  selectedPlan,
  teamId,
}: Readonly<OnboardingPaymentStepProps>) {
  const { mutateAsync: startCheckout } = useTeamPlanCheckout();
  const invalidateTeamPlan = useInvalidateTeamPlan(teamId);
  const [transactionId, setTransactionId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const startedFor = useRef<string | null>(null);
  const usage = useMemo(() => getPlanUsage(plan), [plan]);
  const offer = getPlanCheckoutOffer(plan.trialEligible);
  const checkoutAnalytics = useMemo(
    () => ({ plan: selectedPlan, team_id: teamId }),
    [selectedPlan, teamId],
  );

  useOnboardingStepViewed("payment", teamId);

  useEffect(() => {
    const attemptKey = `${teamId}:${selectedPlan}:${selectedInterval}:${attempt}`;

    if (activationPending || startedFor.current === attemptKey) {
      return;
    }

    startedFor.current = attemptKey;
    setFailed(false);

    startCheckout({ interval: selectedInterval, plan: selectedPlan, teamId })
      .then((result) => {
        setTransactionId(result.transactionId);
      })
      .catch((err: unknown) => {
        setFailed(true);
        toast.error(getPlanCheckoutErrorMessage(err, selectedPlan, usage));
      });
  }, [activationPending, attempt, selectedInterval, selectedPlan, startCheckout, teamId, usage]);

  const handleRetry = useCallback(() => {
    setAttempt((previous) => previous + 1);
  }, []);

  const handleCompleted = useCallback(() => {
    onActivationPending();
    invalidateTeamPlan();
  }, [invalidateTeamPlan, onActivationPending]);

  if (activationPending) {
    return (
      <OnboardingStepShell
        description="No further action is needed."
        heading="Activating your team"
      >
        {activationTimedOut ? (
          <PlanNotice tone="danger">
            Confirmation is taking longer than expected. This page keeps checking and continues once
            the team is active. Contact support if it stays like this.
          </PlanNotice>
        ) : (
          <OnboardingStepLoader label="Confirming your subscription…" />
        )}
      </OnboardingStepShell>
    );
  }

  return (
    <OnboardingStepShell
      back={{ label: "Back to billing address", onClick: onBack }}
      description={
        offer === "trial"
          ? `${CARD_PRIVACY} The first charge is when the trial ends.`
          : `${CARD_PRIVACY} The plan is charged when checkout completes.`
      }
      heading="Add a payment method"
      stickyFooter
    >
      {failed ? (
        <>
          <PlanNotice tone="danger">
            We couldn&apos;t start checkout for this team. Try again in a moment.
          </PlanNotice>
          <Button className="self-start" onClick={handleRetry} size="sm">
            Try again
          </Button>
        </>
      ) : transactionId === null ? (
        <OnboardingStepLoader label="Preparing checkout…" />
      ) : (
        <PlanCheckoutPanel
          analytics={checkoutAnalytics}
          frameClassName="max-sm:-mx-5"
          interval={selectedInterval}
          offer={offer}
          onCompleted={handleCompleted}
          plan={selectedPlan}
          prices={plan.prices}
          stepSummary
          transactionId={transactionId}
        />
      )}
    </OnboardingStepShell>
  );
}
