"use client";

import type { BillingAddressDto, OrganizationDto, ProductDto } from "@huglead/shared/dtos";
import { useCallback } from "react";
import { useOnboardingActivationCompletion } from "./useOnboardingActivationCompletion";
import { useOrganizationBilling } from "./useOrganizationBilling";
import { useOrganizationPlan } from "./useOrganizationPlan";
import { useOrganizationPlanActivationPending } from "./useOrganizationPlanActivationPending";
import { useOrganizationProduct } from "./useOrganizationProduct";

export interface OnboardingSetupState {
  activationTimedOut: boolean;
  address: BillingAddressDto | null;
  confirming: boolean;
  loading: boolean;
  product: ProductDto | null | undefined;
  retryLoad: () => void;
  startActivationPending: () => void;
}

export function useOnboardingSetup(organization: OrganizationDto): OnboardingSetupState {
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
  const {
    data: product,
    isPending: productPending,
    refetch: refetchProduct,
  } = useOrganizationProduct(organization.id, { followsChanges: true });

  const activated = plan !== undefined && plan.status !== null;
  const hasLoaded = plan !== undefined && billing !== undefined;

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

    if (product === undefined) {
      void refetchProduct();
    }
  }, [billing, plan, product, refetchBilling, refetchPlan, refetchProduct]);

  return {
    activationTimedOut,
    address: billing?.address ?? null,
    confirming: activated || activationPending,
    loading: planPending || billingPending || productPending,
    product: hasLoaded ? product : undefined,
    retryLoad,
    startActivationPending,
  };
}
