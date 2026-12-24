"use client";

import { hugleadPlan } from "@huglead/shared/constants";
import { Button } from "@huglead/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import { useInvalidateTeamPlan, useTeamPlanCheckout } from "../../hooks/useTeamPlanCheckout";
import { getCheckoutErrorMessage, isPaymentConfirming } from "./billing/plan/plan.util";
import { PlanCheckoutPanel } from "./billing/plan/PlanCheckoutPanel";
import { PlanNotice } from "./billing/plan/PlanNotice";
import { OnboardingStepLoader } from "./OnboardingStepLoader";
import { OnboardingStepShell } from "./OnboardingStepShell";

const PAYMENT_STEP_INTRO =
  "Card details go directly to our payment processor and never reach Huglead. You're charged " +
  "when checkout completes.";

interface OnboardingPaymentStepProps {
  activationPending: boolean;
  activationTimedOut: boolean;
  onActivationPending: () => void;
  onBack: () => void;
  teamId: string;
}

export function OnboardingPaymentStep({
  activationPending,
  activationTimedOut,
  onActivationPending,
  onBack,
  teamId,
}: Readonly<OnboardingPaymentStepProps>) {
  const { mutateAsync: startCheckout } = useTeamPlanCheckout();
  const invalidateTeamPlan = useInvalidateTeamPlan(teamId);
  const [transactionId, setTransactionId] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const startedFor = useRef<string | null>(null);
  const checkoutAnalytics = useMemo(() => ({ plan: hugleadPlan.KEY, team_id: teamId }), [teamId]);

  useOnboardingStepViewed("payment", teamId);

  useEffect(() => {
    const attemptKey = `${teamId}:${attempt}`;

    if (activationPending || startedFor.current === attemptKey) {
      return;
    }

    startedFor.current = attemptKey;
    setFailure(null);

    startCheckout({ teamId })
      .then((result) => {
        setTransactionId(result.transactionId);
      })
      .catch((err: unknown) => {
        if (isPaymentConfirming(err)) {
          onActivationPending();
          return;
        }

        setFailure(getCheckoutErrorMessage(err));
      });
  }, [activationPending, attempt, onActivationPending, startCheckout, teamId]);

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
      description={PAYMENT_STEP_INTRO}
      heading="Add a payment method"
      stickyFooter
    >
      {failure !== null ? (
        <>
          <PlanNotice tone="danger">{failure}</PlanNotice>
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
          onCompleted={handleCompleted}
          transactionId={transactionId}
        />
      )}
    </OnboardingStepShell>
  );
}
