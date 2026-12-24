"use client";

import type { BillingAddressDto } from "@huglead/shared/dtos";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import type { BillingAddressFormValues } from "./billing/billing-address-form-schema";
import { BillingAddressForm } from "./billing/BillingAddressForm";
import { OnboardingStepShell } from "./OnboardingStepShell";

interface OnboardingAddressStepProps {
  address: BillingAddressDto | null;
  draft: BillingAddressFormValues | null;
  onBack: () => void;
  onDraftChange: (values: BillingAddressFormValues) => void;
  onSaved: () => void;
  teamId: string;
}

export function OnboardingAddressStep({
  address,
  draft,
  onBack,
  onDraftChange,
  onSaved,
  teamId,
}: Readonly<OnboardingAddressStepProps>) {
  useOnboardingStepViewed("address", teamId);

  return (
    <OnboardingStepShell
      back={{ label: "Back to plan", onClick: onBack }}
      description="We use this address for tax calculation and receipts."
      heading="Add your billing address"
      width="address"
    >
      <BillingAddressForm
        address={address}
        initialValues={draft ?? undefined}
        onChange={onDraftChange}
        onSaved={onSaved}
        teamId={teamId}
        variant="continue"
      />
    </OnboardingStepShell>
  );
}
