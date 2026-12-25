"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { BillingAddressDto, OrganizationDto, ProductDto } from "@huglead/shared/dtos";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import type { OnboardingStart } from "../../hooks/useOnboardingStart";
import { useOnboardingStep } from "../../hooks/useOnboardingStep";
import {
  CompanyGoalsFormSchema,
  toCompanyGoalsFormValues,
  type CompanyGoals,
  type CompanyGoalsFormValues,
} from "../../lib/company-goals-form";
import {
  CompanyProfileFormSchema,
  toCompanyProfileFormValues,
  type CompanyProfile,
  type CompanyProfileFormValues,
} from "../../lib/company-profile-form";
import { onboardingProgress } from "../../lib/onboarding-progress";
import { onboardingStepsOf, stepAfter, stepBefore } from "../../lib/onboarding-steps";
import { OnboardingAddressStep } from "./OnboardingAddressStep";
import { OnboardingGoalsStep } from "./OnboardingGoalsStep";
import { OnboardingPaymentStep } from "./OnboardingPaymentStep";
import { OnboardingProfileStep } from "./OnboardingProfileStep";
import { OnboardingWebsiteStep } from "./OnboardingWebsiteStep";

interface OnboardingStepsProps {
  address: BillingAddressDto | null;
  onActivationPending: () => void;
  organization: OrganizationDto;
  product: ProductDto | null;
  returnPath: string | null;
  start: OnboardingStart;
}

export function OnboardingSteps({
  address,
  onActivationPending,
  organization,
  product,
  returnPath,
  start,
}: Readonly<OnboardingStepsProps>) {
  const { id: organizationId, name: organizationName } = organization;
  const [unreadWebsite, setUnreadWebsite] = useState<string | null>(null);
  const facts = useMemo(() => ({ hasAddress: address !== null, product }), [address, product]);
  const { goTo, step } = useOnboardingStep({ facts, organizationId, returnPath });
  const progress = onboardingProgress(step, onboardingStepsOf(product));
  const previous = stepBefore(step, product);

  const profileForm = useForm<CompanyProfileFormValues, unknown, CompanyProfile>({
    resolver: zodResolver(CompanyProfileFormSchema),
    values: useMemo(() => toCompanyProfileFormValues(product), [product]),
  });
  const goalsForm = useForm<CompanyGoalsFormValues, unknown, CompanyGoals>({
    resolver: zodResolver(CompanyGoalsFormSchema),
    values: useMemo(() => toCompanyGoalsFormValues(product), [product]),
  });

  const handleBack = () => {
    if (previous !== null) {
      goTo(previous);
    }
  };

  const handleNext = () => goTo(stepAfter(step, facts));

  const handleWebsiteRead = () => {
    setUnreadWebsite(product?.description === null ? product.website : null);
    handleNext();
  };

  switch (step) {
    case "website":
      return (
        <OnboardingWebsiteStep
          description="We read it and write your company profile. You check it next."
          heading="Start with your website"
          onContinue={handleWebsiteRead}
          organizationId={organizationId}
          product={product}
          progress={progress}
          start={start}
        />
      );
    case "profile":
      return (
        <OnboardingProfileStep
          form={profileForm}
          isPrefilled={product?.description != null}
          onBack={handleBack}
          onSaved={handleNext}
          organizationId={organizationId}
          progress={progress}
          unreadWebsite={product?.description === null ? unreadWebsite : null}
        />
      );
    case "goals":
      return (
        <OnboardingGoalsStep
          form={goalsForm}
          onBack={handleBack}
          onSaved={handleNext}
          organizationId={organizationId}
          progress={progress}
        />
      );
    case "address":
    case "payment":
      return address === null || step === "address" ? (
        <OnboardingAddressStep
          address={address}
          back={previous === null ? undefined : { label: "Back", onClick: handleBack }}
          onSaved={() => goTo("payment")}
          organizationId={organizationId}
          organizationName={organizationName}
          progress={progress}
        />
      ) : (
        <OnboardingPaymentStep
          address={address}
          onActivationPending={onActivationPending}
          onEditAddress={handleBack}
          organizationId={organizationId}
          organizationName={organizationName}
          progress={progress}
        />
      );
  }
}
