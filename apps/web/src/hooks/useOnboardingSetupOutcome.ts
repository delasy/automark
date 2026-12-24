"use client";

import type { BillingDto, TeamDto, TeamPlanDto } from "@huglead/shared/dtos";
import {
  resolveOnboardingSetup,
  type OnboardingSetupOutcome,
  type OnboardingSetupStep,
} from "../lib/onboarding-setup";
import { useOnboardingActivationCompletion } from "./useOnboardingActivationCompletion";
import { useTeamBilling } from "./useTeamBilling";
import { useTeamPlan } from "./useTeamPlan";
import { useTeamPlanActivationPending } from "./useTeamPlanActivationPending";

export interface OnboardingSetupOutcomeState {
  activationPending: boolean;
  activationTimedOut: boolean;
  billing: BillingDto | undefined;
  loading: boolean;
  outcome: OnboardingSetupOutcome;
  plan: TeamPlanDto | undefined;
  startActivationPending: () => void;
}

export function useOnboardingSetupOutcome(
  team: TeamDto,
  requestedStep: OnboardingSetupStep | null,
): OnboardingSetupOutcomeState {
  const {
    clear: clearActivationPending,
    isPending: activationPending,
    pollPace: activationPollPace,
    start: startActivationPending,
    timedOut: activationTimedOut,
  } = useTeamPlanActivationPending(team.id);

  const plan = useTeamPlan(team.id, { activationPollPace });
  const billing = useTeamBilling(team.id);

  const loading = plan.isPending || billing.isPending;

  const outcome = resolveOnboardingSetup({
    activated: plan.data?.accessState === "normal",
    hasAddress: billing.data?.address != null,
    requested: requestedStep,
  });

  useOnboardingActivationCompletion({
    activationPending,
    clearActivationPending,
    loading,
    outcome,
    teamId: team.id,
  });

  return {
    activationPending,
    activationTimedOut,
    billing: billing.data,
    loading,
    outcome,
    plan: plan.data,
    startActivationPending,
  };
}
