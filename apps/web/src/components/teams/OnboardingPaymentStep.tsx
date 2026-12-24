"use client";

import type { BillingInterval, SelfServeTeamPlanKey } from "@huglead/shared/constants";
import type { TeamPlanDto } from "@huglead/shared/dtos";
import { Button } from "@huglead/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import { useInvalidateTeamPlan, useTeamPlanCheckout } from "../../hooks/useTeamPlanCheckout";
import { Note } from "../Note";
import {
  getPlanCheckoutErrorMessage,
  getPlanCheckoutOffer,
  getPlanUsage,
} from "./billing/plan/plan.util";
import { PlanCheckoutPanel } from "./billing/plan/PlanCheckoutPanel";
import { OnboardingStepLoader } from "./OnboardingStepLoader";
import { OnboardingStepShell } from "./OnboardingStepShell";

const CARD_PRIVACY = "Card details go directly to our payment processor and never reach Huglead.";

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
        width="activating"
      >
        {activationTimedOut ? (
          <Note role="alert" tone="danger">
            Confirmation is taking longer than expected. This page keeps checking and continues once
            the team is active. Contact support if it stays like this.
          </Note>
        ) : (
          <OnboardingStepLoader label="Confirming your subscription…" />
        )}
      </OnboardingStepShell>
    );
  }

  return (
    <OnboardingStepShell
      back={{ label: "Back to billing address", onClick: onBack }}
      card={failed || transactionId === null}
      description={
        offer === "trial"
          ? `${CARD_PRIVACY} The first charge is when the trial ends.`
          : `${CARD_PRIVACY} The plan is charged when checkout completes.`
      }
      heading="Add a payment method"
      width="payment"
    >
      {failed ? (
        <Note
          action={
            <Button color="neutral" onClick={handleRetry} size="sm" variant="outline">
              Try again
            </Button>
          }
          role="alert"
          tone="danger"
        >
          We couldn&apos;t start checkout for this team. Try again in a moment.
        </Note>
      ) : transactionId === null ? (
        <div className="grid min-h-123 place-items-center">
          <OnboardingStepLoader label="Preparing checkout…" />
        </div>
      ) : (
        <PlanCheckoutPanel
          analytics={checkoutAnalytics}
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
