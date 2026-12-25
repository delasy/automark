"use client";

import { authQueryParams } from "@huglead/shared/constants";
import type { OrganizationDto } from "@huglead/shared/dtos";
import { safeReturnPath } from "@huglead/shared/utils";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect } from "react";
import { useEnsureOrganization } from "./useEnsureOrganization";
import { useLandingOrganization, useOrganizations } from "./useOrganizations";

interface FailedOnboardingFlow {
  onRetry: () => void;
  status: "failed";
}

interface PendingOnboardingFlow {
  status: "pending";
}

interface ReadyOnboardingFlow {
  returnPath: string | null;
  status: "ready";
  organization: OrganizationDto;
}

type OnboardingFlowState = FailedOnboardingFlow | PendingOnboardingFlow | ReadyOnboardingFlow;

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

  const requestedOrganizationId = searchParams.get("organization") ?? searchParams.get("team");
  const organization =
    organizations?.find((candidate) => candidate.id === requestedOrganizationId) ??
    landingOrganization;

  if (organization !== null && organization !== undefined) {
    const returnPath = safeReturnPath(searchParams.get(authQueryParams.RETURN_PATH));

    return { returnPath, status: "ready", organization };
  }

  return ensureFailed || organizationsFailed
    ? { onRetry, status: "failed" }
    : { status: "pending" };
}
