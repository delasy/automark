"use client";

import { hugleadPlan } from "@huglead/shared/constants";
import type { BillingAddressDto } from "@huglead/shared/dtos";
import { Button } from "@huglead/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PLAN_MONTHLY_PRICE } from "../../content/plan-price";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import {
  useInvalidateOrganizationPlan,
  useOrganizationPlanCheckout,
} from "../../hooks/useOrganizationPlanCheckout";
import type { OnboardingProgressState } from "../../lib/onboarding-progress";
import { Note } from "../Note";
import { BillingAddressCard } from "./billing/BillingAddressCard";
import { getOnboardingCheckoutErrorMessage, isPaymentConfirming } from "./billing/plan/plan.util";
import { PlanPaymentFrame } from "./billing/plan/PlanPaymentFrame";
import { OnboardingStepLoader } from "./OnboardingStepLoader";
import { OnboardingStepShell } from "./OnboardingStepShell";

interface OnboardingPaymentStepProps {
  address: BillingAddressDto;
  notice: string | null;
  onActivationPending: () => void;
  onEditAddress: () => void;
  organizationId: string;
  organizationName: string;
  progress: OnboardingProgressState | null;
}

export function OnboardingPaymentStep({
  address,
  notice,
  onActivationPending,
  onEditAddress,
  organizationId,
  organizationName,
  progress,
}: Readonly<OnboardingPaymentStepProps>) {
  const { mutateAsync: startCheckout } = useOrganizationPlanCheckout();
  const invalidateOrganizationPlan = useInvalidateOrganizationPlan(organizationId);
  const [transactionId, setTransactionId] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const startedFor = useRef<string | null>(null);
  const checkoutAnalytics = useMemo(
    () => ({ plan: hugleadPlan.KEY, organization_id: organizationId }),
    [organizationId],
  );

  useOnboardingStepViewed("payment", organizationId);

  useEffect(() => {
    const attemptKey = `${organizationId}:${attempt}`;

    if (startedFor.current === attemptKey) {
      return;
    }

    startedFor.current = attemptKey;
    setFailure(null);

    startCheckout({ organizationId })
      .then((result) => {
        setTransactionId(result.transactionId);
      })
      .catch((err: unknown) => {
        if (isPaymentConfirming(err)) {
          onActivationPending();
          return;
        }

        setFailure(getOnboardingCheckoutErrorMessage(err));
      });
  }, [attempt, onActivationPending, startCheckout, organizationId]);

  const handleRetry = useCallback(() => {
    setAttempt((previous) => previous + 1);
  }, []);

  const handleCompleted = useCallback(() => {
    onActivationPending();
    invalidateOrganizationPlan();
  }, [invalidateOrganizationPlan, onActivationPending]);

  return (
    <OnboardingStepShell
      aside={<BillingAddressCard address={address} onEdit={onEditAddress} />}
      back={{ label: "Back", onClick: onEditAddress }}
      description={
        <>
          For <strong className="font-medium wrap-anywhere text-fg">{organizationName}</strong>.
          Billed today, then every month. Cancel any time. Tax may be added.
        </>
      }
      heading={`Pay ${PLAN_MONTHLY_PRICE}`}
      notice={notice}
      progress={progress}
    >
      {failure !== null ? (
        <Note
          action={
            <Button
              className="max-sm:w-full"
              color="neutral"
              onClick={handleRetry}
              size="sm"
              variant="outline"
            >
              Try again
            </Button>
          }
          className="max-sm:flex-wrap max-sm:items-start"
          role="alert"
          tone="danger"
        >
          {failure}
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
