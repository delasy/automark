"use client";

import { authQueryParams } from "@huglead/shared/constants";
import type { OrganizationDto } from "@huglead/shared/dtos";
import { safeReturnPath } from "@huglead/shared/utils";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect } from "react";
import { onboardingQueryParams } from "../lib/onboarding-steps";
import { useEnsureOrganization } from "./useEnsureOrganization";
import { useLandingOrganization, useOrganizations } from "./useOrganizations";

interface FailedOnboardingFlow {
  onRetry: () => void;
  status: "failed";
}

interface NewOrganizationFlow {
  current: OrganizationDto;
  status: "new";
}

interface PendingOnboardingFlow {
  status: "pending";
}

interface ReadyOnboardingFlow {
  organization: OrganizationDto;
  status: "ready";
}

type OnboardingFlowState = (
  FailedOnboardingFlow | NewOrganizationFlow | PendingOnboardingFlow | ReadyOnboardingFlow
) & { returnPath: string | null };

export function useOnboardingFlow(): OnboardingFlowState {
  const searchParams = useSearchParams();
  const { data: organizations } = useOrganizations();
  const {
    data: landingOrganization,
    isError: organizationsFailed,
    refetch: refetchOrganizations,
  } = useLandingOrganization();
  const { isError: ensureFailed, mutate: ensureOrganization } = useEnsureOrganization();
  const hasNoOrganization = landingOrganization === null;

  useEffect(() => {
    if (hasNoOrganization) {
      ensureOrganization();
    }
  }, [ensureOrganization, hasNoOrganization]);

  const onRetry = useCallback(() => {
    if (hasNoOrganization) {
      ensureOrganization();
    } else {
      void refetchOrganizations();
    }
  }, [ensureOrganization, hasNoOrganization, refetchOrganizations]);

  const returnPath = safeReturnPath(searchParams.get(authQueryParams.RETURN_PATH));
  const requestedOrganizationId =
    searchParams.get(onboardingQueryParams.ORGANIZATION) ?? searchParams.get("team");

  if (landingOrganization === null || landingOrganization === undefined) {
    return ensureFailed || organizationsFailed
      ? { onRetry, returnPath, status: "failed" }
      : { returnPath, status: "pending" };
  }

  if (requestedOrganizationId === null && searchParams.has(onboardingQueryParams.NEW)) {
    return { current: landingOrganization, returnPath, status: "new" };
  }

  return {
    organization:
      organizations?.find((candidate) => candidate.id === requestedOrganizationId) ??
      landingOrganization,
    returnPath,
    status: "ready",
  };
}
