"use client";

import { routes } from "@huglead/shared/constants";
import type { OrganizationDto } from "@huglead/shared/dtos";
import { redirect } from "next/navigation";
import { lazy, Suspense, useCallback, useRef } from "react";
import { useOnboardingFlow } from "../../hooks/useOnboardingFlow";
import { useOnboardingStart, type OnboardingStart } from "../../hooks/useOnboardingStart";
import { useOrganizationPlanActivationPending } from "../../hooks/useOrganizationPlanActivationPending";
import { landingRoute } from "../../lib/landing-route";
import { OnboardingErrorStep } from "./OnboardingErrorStep";
import { OnboardingSetupSkeleton } from "./OnboardingSetupSkeleton";
import { OnboardingTopBar } from "./OnboardingTopBar";

const OnboardingNewOrganization = lazy(() =>
  import("./OnboardingNewOrganization").then((module) => ({
    default: module.OnboardingNewOrganization,
  })),
);

const OnboardingSetup = lazy(() =>
  import("./OnboardingSetup").then((module) => ({ default: module.OnboardingSetup })),
);

interface OnboardingCheckoutProps {
  onRetryLoad: () => void;
  organization: OrganizationDto;
  returnPath: string | null;
  start: OnboardingStart;
}

function OnboardingCheckout({
  onRetryLoad,
  organization,
  returnPath,
  start,
}: Readonly<OnboardingCheckoutProps>) {
  const { isPending: activationPending } = useOrganizationPlanActivationPending(organization.id);
  const finishingActivation = activationPending && organization.accessState === "normal";

  if (!organization.onboardingRequired && !finishingActivation) {
    redirect(
      landingRoute(organization, returnPath ?? routes.organizationConnect(organization.slug)),
    );
  }

  return (
    <Suspense fallback={<OnboardingSetupSkeleton />}>
      <OnboardingSetup
        key={organization.id}
        onRetryLoad={onRetryLoad}
        organization={organization}
        returnPath={returnPath}
        start={start}
      />
    </Suspense>
  );
}

interface OnboardingContentProps {
  onRetryLoad: () => void;
}

function OnboardingContent({ onRetryLoad }: Readonly<OnboardingContentProps>) {
  const flow = useOnboardingFlow();
  const { returnPath } = flow;
  const organizationId = flow.status === "ready" ? flow.organization.id : null;
  const start = useOnboardingStart({ organizationId, returnPath });

  switch (flow.status) {
    case "failed":
      return (
        <OnboardingErrorStep
          description="Nothing has been charged. Check your connection and try again."
          heading="We couldn't prepare your account"
          onRetry={() => {
            onRetryLoad();
            flow.onRetry();
          }}
        />
      );
    case "new":
      return (
        <Suspense fallback={<OnboardingSetupSkeleton />}>
          <OnboardingNewOrganization current={flow.current} start={start} />
        </Suspense>
      );
    case "pending":
      return <OnboardingSetupSkeleton />;
    case "ready":
      return (
        <OnboardingCheckout
          onRetryLoad={onRetryLoad}
          organization={flow.organization}
          returnPath={returnPath}
          start={start}
        />
      );
  }
}

export function OnboardingFlow() {
  const contentRef = useRef<HTMLDivElement>(null);

  const handleRetryLoad = useCallback(() => {
    contentRef.current?.focus();
  }, []);

  return (
    <div className="flex min-h-dvh shrink-0 flex-col">
      <OnboardingTopBar />

      <div className="flex flex-1 flex-col outline-none" ref={contentRef} tabIndex={-1}>
        <OnboardingContent onRetryLoad={handleRetryLoad} />
      </div>
    </div>
  );
}
