"use client";

import type { BillingAddressDto } from "@huglead/shared/dtos";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import { BillingAddressForm } from "./billing/BillingAddressForm";
import { OnboardingStepShell } from "./OnboardingStepShell";

interface OnboardingAddressStepProps {
  address: BillingAddressDto | null;
  onSaved: () => void;
  organizationId: string;
}

export function OnboardingAddressStep({
  address,
  onSaved,
  organizationId,
}: Readonly<OnboardingAddressStepProps>) {
  useOnboardingStepViewed("address", organizationId);

  return (
    <OnboardingStepShell
      description="We use it for tax and receipts. Payment comes next."
      heading="Billing address"
      step="address"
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
