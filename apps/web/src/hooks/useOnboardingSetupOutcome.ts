"use client";

import type { BillingAddressDto, OrganizationDto } from "@huglead/shared/dtos";
import { useCallback } from "react";
import { resolveOnboardingSetup, type OnboardingSetupOutcome } from "../lib/onboarding-setup";
import { useOnboardingActivationCompletion } from "./useOnboardingActivationCompletion";
import { useOrganizationBilling } from "./useOrganizationBilling";
import { useOrganizationPlan } from "./useOrganizationPlan";
import { useOrganizationPlanActivationPending } from "./useOrganizationPlanActivationPending";

export interface OnboardingSetupOutcomeState {
  activationTimedOut: boolean;
  address: BillingAddressDto | null;
  loadFailed: boolean;
  loading: boolean;
  outcome: OnboardingSetupOutcome;
  retryLoad: () => void;
  startActivationPending: () => void;
}

export function useOnboardingSetupOutcome(
  organization: OrganizationDto,
  editingAddress: boolean,
): OnboardingSetupOutcomeState {
  const {
    clear: clearActivationPending,
    isPending: activationPending,
    pollPace: activationPollPace,
    start: startActivationPending,
    timedOut: activationTimedOut,
  } = useOrganizationPlanActivationPending(organization.id);

  const {
    data: plan,
    isPending: planPending,
    refetch: refetchPlan,
  } = useOrganizationPlan(organization.id, { activationPollPace });
  const {
    data: billing,
    isPending: billingPending,
    refetch: refetchBilling,
  } = useOrganizationBilling(organization.id);

  const activated = plan !== undefined && plan.status !== null;
  const address = billing?.address ?? null;

  useOnboardingActivationCompletion({
    activated,
    activationPending,
    clearActivationPending,
    organizationId: organization.id,
  });

  const retryLoad = useCallback(() => {
    if (plan === undefined) {
      void refetchPlan();
    }

    if (billing === undefined) {
      void refetchBilling();
    }
  }, [billing, plan, refetchBilling, refetchPlan]);

  return {
    activationTimedOut,
    address,
    loadFailed: plan === undefined || billing === undefined,
    loading: planPending || billingPending,
    outcome: resolveOnboardingSetup({
      confirming: activated || activationPending,
      editingAddress,
      hasAddress: address !== null,
    }),
    retryLoad,
    startActivationPending,
  };
}
