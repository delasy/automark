"use client";

import { hugleadPlan } from "@huglead/shared/constants";
import type { BillingAddressDto } from "@huglead/shared/dtos";
import { Button } from "@huglead/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PLAN_MONTHLY_PRICE } from "../../content/plan-price";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import { useInvalidateTeamPlan, useTeamPlanCheckout } from "../../hooks/useTeamPlanCheckout";
import { Note } from "../Note";
import { BillingAddressLines } from "./billing/BillingAddressLines";
import { getCheckoutErrorMessage, isPaymentConfirming } from "./billing/plan/plan.util";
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
    >
      <div className="mb-4.5 flex items-start justify-between gap-4 border-b border-border pb-4.5">
        <BillingAddressLines address={address} />

        <Button className="shrink-0" onClick={onEditAddress} size="sm" variant="link">
          Edit
        </Button>
      </div>

      {failure !== null ? (
        <Note
          action={
            <Button color="neutral" onClick={handleRetry} size="sm" variant="outline">
              Try again
            </Button>
          }
          role="alert"
          tone="danger"
        >
          {failure} Nothing has been charged.
        </Note>
      ) : transactionId === null ? (
        <div className="grid min-h-123 place-items-center">
          <OnboardingStepLoader label="Preparing checkout…" />
        </div>
      ) : (
        <PlanPaymentFrame
          analytics={checkoutAnalytics}
          frameClassName="max-sm:-mx-4.5"
          onCompleted={handleCompleted}
          transactionId={transactionId}
        />
      )}
    </OnboardingStepShell>
  );
}
