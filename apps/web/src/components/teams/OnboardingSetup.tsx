"use client";

import { routes } from "@huglead/shared/constants";
import type { TeamDto } from "@huglead/shared/dtos";
import { redirect } from "next/navigation";
import { useCallback, useRef } from "react";
import { useOnboardingSetupOutcome } from "../../hooks/useOnboardingSetupOutcome";
import type { OnboardingSetupStep } from "../../lib/onboarding-setup";
import type { BillingAddressFormValues } from "./billing/billing-address-form-schema";
import { OnboardingActivatedStep } from "./OnboardingActivatedStep";
import { OnboardingAddressStep } from "./OnboardingAddressStep";
import { OnboardingPaymentStep } from "./OnboardingPaymentStep";
import { OnboardingPlanStep } from "./OnboardingPlanStep";
import { OnboardingSetupLoadError } from "./OnboardingSetupLoadError";
import { OnboardingSetupSkeleton } from "./OnboardingSetupSkeleton";

interface OnboardingSetupProps {
  onBackToDetails: () => void;
  onRetryLoad: () => void;
  onStepChange: (step: OnboardingSetupStep) => void;
  requestedStep: OnboardingSetupStep | null;
  team: TeamDto;
}

export function OnboardingSetup({
  onBackToDetails,
  onRetryLoad,
  onStepChange,
  requestedStep,
  team,
}: Readonly<OnboardingSetupProps>) {
  const addressDraft = useRef<BillingAddressFormValues | null>(null);
  const setup = useOnboardingSetupOutcome(team, requestedStep);
  const { billing, outcome, plan, retryLoad, selectedPlan } = setup;

  const handlePlanSelected = useCallback(() => {
    onStepChange("address");
  }, [onStepChange]);

  const handleBackToPlan = useCallback(() => {
    onStepChange("plan");
  }, [onStepChange]);

  const handleDraftChange = useCallback((values: BillingAddressFormValues) => {
    addressDraft.current = values;
  }, []);

  const handleAddressSaved = useCallback(() => {
    onStepChange("payment");
  }, [onStepChange]);

  const handleBackToAddress = useCallback(() => {
    onStepChange("address");
  }, [onStepChange]);

  const handleRetryLoad = useCallback(() => {
    onRetryLoad();
    retryLoad();
  }, [onRetryLoad, retryLoad]);

  if (setup.loading) {
    return <OnboardingSetupSkeleton step={requestedStep} />;
  }

  if (plan === undefined) {
    return (
      <OnboardingSetupLoadError heading="We couldn't load your plan" onRetry={handleRetryLoad} />
    );
  }

  if (billing === undefined) {
    return (
      <OnboardingSetupLoadError
        heading="We couldn't load your billing address"
        onRetry={handleRetryLoad}
      />
    );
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
        onBack={handleBackToPlan}
        onDraftChange={handleDraftChange}
        onSaved={handleAddressSaved}
        teamId={team.id}
      />
    );
  }

  if (outcome === "payment" && selectedPlan !== null) {
    return (
      <OnboardingPaymentStep
        activationPending={setup.activationPending}
        activationTimedOut={setup.activationTimedOut}
        onActivationPending={setup.startActivationPending}
        onBack={handleBackToAddress}
        plan={plan}
        selectedInterval={setup.selectedInterval}
        selectedPlan={selectedPlan}
        teamId={team.id}
      />
    );
  }

  return (
    <OnboardingPlanStep
      onBack={onBackToDetails}
      onSelected={handlePlanSelected}
      plan={plan}
      teamId={team.id}
    />
  );
}
