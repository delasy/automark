"use client";

import {
  isSelfServePlan,
  type BillingInterval,
  type SelfServeTeamPlanKey,
  type TeamPlanKey,
} from "@huglead/shared/constants";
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

interface OnboardingSelection {
  activePlan: TeamPlanKey | null;
  selectedInterval: BillingInterval;
  selectedPlan: SelfServeTeamPlanKey | null;
}

export interface OnboardingSetupOutcomeState {
  activationPending: boolean;
  activationTimedOut: boolean;
  billing: BillingDto | undefined;
  loading: boolean;
  outcome: OnboardingSetupOutcome;
  plan: TeamPlanDto | undefined;
  retryLoad: () => void;
  selectedInterval: BillingInterval;
  selectedPlan: SelfServeTeamPlanKey | null;
  startActivationPending: () => void;
}

function toOnboardingSelection(plan: TeamPlanDto | undefined): OnboardingSelection {
  const picked = plan?.onboardingPlan ?? null;

  return {
    activePlan: plan?.plan ?? picked,
    selectedInterval: plan?.onboardingBillingInterval ?? "month",
    selectedPlan: picked !== null && isSelfServePlan(picked) ? picked : null,
  };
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

  const { activePlan, selectedInterval, selectedPlan } = toOnboardingSelection(plan.data);
  const loading = plan.isPending || billing.isPending;

  const retryLoad = () => {
    for (const query of [plan, billing]) {
      if (query.data === undefined) {
        void query.refetch();
      }
    }
  };

  const outcome = resolveOnboardingSetup({
    activated: plan.data?.accessState === "normal",
    hasAddress: billing.data?.address != null,
    hasPlan: selectedPlan !== null,
    requested: requestedStep,
  });

  useOnboardingActivationCompletion({
    activationPending,
    activePlan,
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
    retryLoad,
    selectedInterval,
    selectedPlan,
    startActivationPending,
  };
}
