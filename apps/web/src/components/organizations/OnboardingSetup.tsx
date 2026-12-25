"use client";

import type { OrganizationDto } from "@huglead/shared/dtos";
import { useCallback, useState } from "react";
import { useOnboardingSetupOutcome } from "../../hooks/useOnboardingSetupOutcome";
import { OnboardingAddressStep } from "./OnboardingAddressStep";
import { OnboardingConfirmingStep } from "./OnboardingConfirmingStep";
import { OnboardingErrorStep } from "./OnboardingErrorStep";
import { OnboardingPaymentStep } from "./OnboardingPaymentStep";
import { OnboardingSetupSkeleton } from "./OnboardingSetupSkeleton";

interface OnboardingSetupProps {
  onRetryLoad: () => void;
  organization: OrganizationDto;
}

export function OnboardingSetup({ onRetryLoad, organization }: Readonly<OnboardingSetupProps>) {
  const [editingAddress, setEditingAddress] = useState(false);
  const setup = useOnboardingSetupOutcome(organization, editingAddress);
  const { address, outcome, retryLoad } = setup;

  const handleAddressSaved = useCallback(() => setEditingAddress(false), []);
  const handleEditAddress = useCallback(() => setEditingAddress(true), []);

  const handleRetryLoad = useCallback(() => {
    onRetryLoad();
    retryLoad();
  }, [onRetryLoad, retryLoad]);

  if (setup.loading) {
    return <OnboardingSetupSkeleton />;
  }

  if (setup.loadFailed) {
    return (
      <OnboardingErrorStep
        description="Check your connection and try again."
        heading="We couldn't load your checkout"
        onRetry={handleRetryLoad}
      />
    );
  }

  if (outcome === "confirming") {
    return <OnboardingConfirmingStep timedOut={setup.activationTimedOut} />;
  }

  if (outcome === "address" || address === null) {
    return (
      <OnboardingAddressStep
        address={address}
        onSaved={handleAddressSaved}
        organizationId={organization.id}
      />
    );
  }

  return (
    <OnboardingPaymentStep
      address={address}
      onActivationPending={setup.startActivationPending}
      onEditAddress={handleEditAddress}
      organizationId={organization.id}
      organizationName={organization.name}
    />
  );
}
