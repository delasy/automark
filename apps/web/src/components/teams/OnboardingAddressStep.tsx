"use client";

import type { BillingAddressDto } from "@huglead/shared/dtos";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import { BillingAddressForm } from "./billing/BillingAddressForm";
import { OnboardingStepShell } from "./OnboardingStepShell";

interface OnboardingAddressStepProps {
  address: BillingAddressDto | null;
  onSaved: () => void;
  teamId: string;
}

export function OnboardingAddressStep({
  address,
  onSaved,
  teamId,
}: Readonly<OnboardingAddressStepProps>) {
  useOnboardingStepViewed("address", teamId);

  return (
    <OnboardingStepShell
      description="We use it for tax and receipts. Payment comes next."
      heading="Billing address"
    >
      <BillingAddressForm address={address} onSaved={onSaved} teamId={teamId} variant="continue" />
    </OnboardingStepShell>
  );
}
