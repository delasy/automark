"use client";

import { hugleadPlan } from "@huglead/shared/constants";
import type { BillingAddressDto } from "@huglead/shared/dtos";
import { Button } from "@huglead/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PLAN_MONTHLY_PRICE } from "../../content/plan-price";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import { useInvalidateTeamPlan, useTeamPlanCheckout } from "../../hooks/useTeamPlanCheckout";
import { BillingAddressLines } from "./billing/BillingAddressLines";
import { getCheckoutErrorMessage, isPaymentConfirming } from "./billing/plan/plan.util";
import { PlanNotice } from "./billing/plan/PlanNotice";
import { PlanPaymentFrame } from "./billing/plan/PlanPaymentFrame";
import { OnboardingStepLoader } from "./OnboardingStepLoader";
import { OnboardingStepShell } from "./OnboardingStepShell";

interface OnboardingPaymentStepProps {
  address: BillingAddressDto;
  onActivationPending: () => void;
  onEditAddress: () => void;
  teamId: string;
}

export function OnboardingPaymentStep({
  address,
  onActivationPending,
  onEditAddress,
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

    if (startedFor.current === attemptKey) {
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
  }, [attempt, onActivationPending, startCheckout, teamId]);

  const handleRetry = useCallback(() => {
    setAttempt((previous) => previous + 1);
  }, []);

  const handleCompleted = useCallback(() => {
    onActivationPending();
    invalidateTeamPlan();
  }, [invalidateTeamPlan, onActivationPending]);

  return (
    <OnboardingStepShell
      back={{ label: "Back", onClick: onEditAddress }}
      description="Billed today, then every month. Cancel any time. Tax may be added."
      heading={`Pay ${PLAN_MONTHLY_PRICE}`}
      stickyFooter
    >
      <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
        <BillingAddressLines address={address} />

        <Button className="shrink-0" onClick={onEditAddress} size="sm" variant="link">
          Edit
        </Button>
      </div>

      {failure !== null ? (
        <>
          <PlanNotice tone="danger">{failure} Nothing has been charged.</PlanNotice>
          <Button className="self-start" onClick={handleRetry} size="sm">
            Try again
          </Button>
        </>
      ) : transactionId === null ? (
        <OnboardingStepLoader label="Preparing checkout…" />
      ) : (
        <PlanPaymentFrame
          analytics={checkoutAnalytics}
          className="max-sm:-mx-5"
          onCompleted={handleCompleted}
          transactionId={transactionId}
        />
      )}
    </OnboardingStepShell>
  );
}
