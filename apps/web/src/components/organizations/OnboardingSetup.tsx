"use client";

import type { OrganizationDto } from "@huglead/shared/dtos";
import { useCallback } from "react";
import { useOnboardingSetup } from "../../hooks/useOnboardingSetup";
import type { OnboardingStart } from "../../hooks/useOnboardingStart";
import { OnboardingConfirmingStep } from "./OnboardingConfirmingStep";
import { OnboardingErrorStep } from "./OnboardingErrorStep";
import { OnboardingSetupSkeleton } from "./OnboardingSetupSkeleton";
import { OnboardingSteps } from "./OnboardingSteps";

interface OnboardingSetupProps {
  onRetryLoad: () => void;
  organization: OrganizationDto;
  returnPath: string | null;
  start: OnboardingStart;
}

export function OnboardingSetup({
  onRetryLoad,
  organization,
  returnPath,
  start,
}: Readonly<OnboardingSetupProps>) {
  const setup = useOnboardingSetup(organization);
  const { product, retryLoad } = setup;

  const handleRetryLoad = useCallback(() => {
    onRetryLoad();
    retryLoad();
  }, [onRetryLoad, retryLoad]);

  if (setup.loading) {
    return <OnboardingSetupSkeleton />;
  }

  if (product === undefined) {
    return (
      <OnboardingErrorStep
        description="Check your connection and try again."
        heading="We couldn't load your setup"
        onRetry={handleRetryLoad}
      />
    );
  }

  if (setup.confirming) {
    return <OnboardingConfirmingStep timedOut={setup.activationTimedOut} />;
  }

  return (
    <OnboardingSteps
      address={setup.address}
      onActivationPending={setup.startActivationPending}
      organization={organization}
      product={product}
      returnPath={returnPath}
      start={start}
    />
  );
}
