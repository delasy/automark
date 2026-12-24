"use client";

import type { TeamDto } from "@huglead/shared/dtos";
import { useCallback, useState } from "react";
import { useOnboardingSetupOutcome } from "../../hooks/useOnboardingSetupOutcome";
import { OnboardingAddressStep } from "./OnboardingAddressStep";
import { OnboardingConfirmingStep } from "./OnboardingConfirmingStep";
import { OnboardingErrorStep } from "./OnboardingErrorStep";
import { OnboardingPaymentStep } from "./OnboardingPaymentStep";
import { OnboardingSetupSkeleton } from "./OnboardingSetupSkeleton";

interface OnboardingSetupProps {
  onRetryLoad: () => void;
  team: TeamDto;
}

export function OnboardingSetup({ onRetryLoad, team }: Readonly<OnboardingSetupProps>) {
  const [editingAddress, setEditingAddress] = useState(false);
  const setup = useOnboardingSetupOutcome(team, editingAddress);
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
      <OnboardingAddressStep address={address} onSaved={handleAddressSaved} teamId={team.id} />
    );
  }

  return (
    <OnboardingPaymentStep
      address={address}
      onActivationPending={setup.startActivationPending}
      onEditAddress={handleEditAddress}
      teamId={team.id}
    />
  );
}
