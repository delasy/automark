"use client";

import { analyticsEvents, hugleadPlan } from "@huglead/shared/constants";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { captureAnalyticsEvent } from "../lib/analytics";
import { invalidateOrganizationsData } from "../lib/organizations-cache";

interface UseOnboardingActivationCompletionOptions {
  activated: boolean;
  activationPending: boolean;
  clearActivationPending: () => void;
  organizationId: string;
}

export function useOnboardingActivationCompletion({
  activated,
  activationPending,
  clearActivationPending,
  organizationId,
}: UseOnboardingActivationCompletionOptions): void {
  const queryClient = useQueryClient();
  const activationHandled = useRef(false);

  useEffect(() => {
    if (!activated) {
      activationHandled.current = false;
      return;
    }

    if (activationHandled.current) {
      return;
    }

    activationHandled.current = true;

    if (activationPending) {
      captureAnalyticsEvent(analyticsEvents.onboardingCompleted, {
        plan: hugleadPlan.KEY,
        organization_id: organizationId,
      });
    }

    clearActivationPending();
    void invalidateOrganizationsData(queryClient);
  }, [activated, activationPending, clearActivationPending, queryClient, organizationId]);
}
