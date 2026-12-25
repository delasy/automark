"use client";

import type { BillingAddressDto } from "@huglead/shared/dtos";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import type { OnboardingProgressState } from "../../lib/onboarding-progress";
import { BillingAddressForm } from "./billing/BillingAddressForm";
import { OnboardingStepShell, type OnboardingStepBack } from "./OnboardingStepShell";

interface OnboardingAddressStepProps {
  address: BillingAddressDto | null;
  back?: OnboardingStepBack;
  notice: string | null;
  onSaved: () => void;
  organizationId: string;
  organizationName: string;
  progress: OnboardingProgressState | null;
}

export function OnboardingAddressStep({
  address,
  back,
  notice,
  onSaved,
  organizationId,
  organizationName,
  progress,
}: Readonly<OnboardingAddressStepProps>) {
  useOnboardingStepViewed("address", organizationId);

  return (
    <OnboardingStepShell
      back={back}
      description={
        <>
          For <strong className="font-medium wrap-anywhere text-fg">{organizationName}</strong>. We
          use it for tax and receipts. Payment comes next.
        </>
      }
      heading="Billing address"
      notice={notice}
      progress={progress}
    >
      <BillingAddressForm
        address={address}
        onSaved={onSaved}
        organizationId={organizationId}
        variant="continue"
      />
    </OnboardingStepShell>
  );
}
