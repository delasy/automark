"use client";

import { routes } from "@huglead/shared/constants";
import type { TeamDto } from "@huglead/shared/dtos";
import { redirect } from "next/navigation";
import { useCallback, type RefObject } from "react";
import { useOnboardingSetupOutcome } from "../../hooks/useOnboardingSetupOutcome";
import type { OnboardingSetupStep } from "../../lib/onboarding-setup";
import type { BillingAddressFormValues } from "./billing/billing-address-form-schema";
import { OnboardingActivatedStep } from "./OnboardingActivatedStep";
import { OnboardingAddressStep } from "./OnboardingAddressStep";
import { OnboardingPaymentStep } from "./OnboardingPaymentStep";
import { OnboardingSetupLoadError } from "./OnboardingSetupLoadError";
import { OnboardingSetupSkeleton } from "./OnboardingSetupSkeleton";

interface OnboardingSetupProps {
  addressDraft: RefObject<BillingAddressFormValues | null>;
  onBackToDetails: () => void;
  onStepChange: (step: OnboardingSetupStep) => void;
  requestedStep: OnboardingSetupStep | null;
  team: TeamDto;
}

export function OnboardingSetup({
  addressDraft,
  onBackToDetails,
  onStepChange,
  requestedStep,
  team,
}: Readonly<OnboardingSetupProps>) {
  const setup = useOnboardingSetupOutcome(team, requestedStep);
  const { billing, outcome, plan } = setup;

  const handleDraftChange = useCallback(
    (values: BillingAddressFormValues) => {
      addressDraft.current = values;
    },
    [addressDraft],
  );

  const handleAddressSaved = useCallback(() => {
    onStepChange("payment");
  }, [onStepChange]);

  const handleBackToAddress = useCallback(() => {
    onStepChange("address");
  }, [onStepChange]);

  if (setup.loading) {
    return <OnboardingSetupSkeleton step={requestedStep} />;
  }

  if (plan === undefined) {
    return <OnboardingSetupLoadError heading="We couldn't load your subscription" />;
  }

  if (billing === undefined) {
    return <OnboardingSetupLoadError heading="We couldn't load your billing address" />;
  }

  if (outcome === "activated") {
    return <OnboardingActivatedStep activationPending={setup.activationPending} team={team} />;
  }

  if (outcome !== requestedStep) {
    redirect(routes.onboardingTeam(team.id, outcome));
  }

  if (outcome === "address") {
    return (
      <OnboardingAddressStep
        address={billing.address}
        draft={addressDraft.current}
        onBack={onBackToDetails}
        onDraftChange={handleDraftChange}
        onSaved={handleAddressSaved}
        teamId={team.id}
      />
    );
  }

  return (
    <OnboardingPaymentStep
      activationPending={setup.activationPending}
      activationTimedOut={setup.activationTimedOut}
      onActivationPending={setup.startActivationPending}
      onBack={handleBackToAddress}
      teamId={team.id}
    />
  );
}
