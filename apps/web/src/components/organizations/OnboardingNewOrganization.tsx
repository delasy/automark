"use client";

import { onboardingSteps } from "@huglead/shared/constants";
import type { OrganizationDto } from "@huglead/shared/dtos";
import { useRouter } from "next/navigation";
import { PLAN_MONTHLY_PRICE } from "../../content/plan-price";
import type { OnboardingStart } from "../../hooks/useOnboardingStart";
import { landingRoute } from "../../lib/landing-route";
import { onboardingProgress } from "../../lib/onboarding-progress";
import { OnboardingWebsiteStep } from "./OnboardingWebsiteStep";

interface OnboardingNewOrganizationProps {
  current: OrganizationDto;
  start: OnboardingStart;
}

export function OnboardingNewOrganization({
  current,
  start,
}: Readonly<OnboardingNewOrganizationProps>) {
  const router = useRouter();

  return (
    <OnboardingWebsiteStep
      back={{ label: "Back", onClick: () => router.push(landingRoute(current)) }}
      description={
        <>
          It gets its own product and leads, for {PLAN_MONTHLY_PRICE}.{" "}
          <strong className="font-medium wrap-anywhere text-fg">{current.name}</strong> stays as it
          is.
        </>
      }
      heading="Start a new organization"
      organizationId={null}
      product={null}
      progress={onboardingProgress("website", onboardingSteps)}
      start={start}
    />
  );
}
