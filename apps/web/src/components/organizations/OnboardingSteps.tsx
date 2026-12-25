"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { OnboardingStep } from "@huglead/shared/constants";
import type { BillingAddressDto, OrganizationDto, ProductDto } from "@huglead/shared/dtos";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { useStopCustomer } from "../../hooks/useCustomerJob";
import { useFillsInCustomer } from "../../hooks/useFillsInCustomer";
import { useKeywordIdeas } from "../../hooks/useKeywordIdeas";
import type { OnboardingStart } from "../../hooks/useOnboardingStart";
import { useOnboardingStep } from "../../hooks/useOnboardingStep";
import { useStartPreview } from "../../hooks/useStartPreview";
import { useTargetingDraft } from "../../hooks/useTargetingDraft";
import { getErrorMessage } from "../../lib/api-response";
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
import {
  hasPreview,
  isWritingCustomer,
  onboardingStepsOf,
  stepAfter,
  stepBefore,
} from "../../lib/onboarding-steps";
import { OnboardingAddressStep } from "./OnboardingAddressStep";
import { OnboardingCompaniesStep } from "./OnboardingCompaniesStep";
import { OnboardingCompetitorsStep } from "./OnboardingCompetitorsStep";
import { OnboardingCustomerStep } from "./OnboardingCustomerStep";
import { OnboardingExclusionsStep } from "./OnboardingExclusionsStep";
import { OnboardingGoalsStep } from "./OnboardingGoalsStep";
import { OnboardingKeywordsStep } from "./OnboardingKeywordsStep";
import { OnboardingLeadsStep } from "./OnboardingLeadsStep";
import { OnboardingPaymentStep } from "./OnboardingPaymentStep";
import { OnboardingProfileStep } from "./OnboardingProfileStep";
import { OnboardingReviewStep } from "./OnboardingReviewStep";
import { OnboardingSignalsStep } from "./OnboardingSignalsStep";
import { OnboardingTitlesStep } from "./OnboardingTitlesStep";
import { OnboardingWebsiteStep } from "./OnboardingWebsiteStep";

const NO_PREVIEW =
  "We can't show you leads before you pay right now. Huglead starts looking once you subscribe.";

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
  const [refusedOn, setRefusedOn] = useState<OnboardingStep | null>(null);
  const { fillIn, fillsInCustomer } = useFillsInCustomer(product);
  const facts = useMemo(
    () => ({ fillsInCustomer, hasAddress: address !== null, product }),
    [address, fillsInCustomer, product],
  );
  const { goTo, step } = useOnboardingStep({ facts, organizationId, returnPath });
  const progress = onboardingProgress(step, onboardingStepsOf(product));
  const previous = stepBefore(step, product);
  const targeting = useTargetingDraft({ organizationId, product });
  const ideas = useKeywordIdeas(organizationId);
  const { mutate: stopCustomer } = useStopCustomer(organizationId);
  const { isPending: isStartingPreview, mutate: startPreview } = useStartPreview(organizationId);
  const isLeftRunning = step !== "customer" && isWritingCustomer(product);

  const profileForm = useForm<CompanyProfileFormValues, unknown, CompanyProfile>({
    resolver: zodResolver(CompanyProfileFormSchema),
    values: useMemo(() => toCompanyProfileFormValues(product), [product]),
  });
  const goalsForm = useForm<CompanyGoalsFormValues, unknown, CompanyGoals>({
    resolver: zodResolver(CompanyGoalsFormSchema),
    values: useMemo(() => toCompanyGoalsFormValues(product), [product]),
  });

  useEffect(() => {
    if (isLeftRunning) {
      stopCustomer();
    }
  }, [isLeftRunning, stopCustomer]);

  const handleBack = () => {
    if (previous !== null) {
      goTo(previous);
    }
  };

  const handleNext = () => goTo(stepAfter(step, facts));

  const handleNoPreview = () => {
    const next = stepAfter("leads", facts);
    setRefusedOn(next);
    goTo(next);
  };

  const handleStartPreview = () => {
    startPreview(undefined, {
      onError: (err) => {
        if (step === "review") {
          handleNoPreview();
        } else {
          toast.error(getErrorMessage(err, "Couldn't start the search. Please try again."));
        }
      },
      onSuccess: ({ status }) => {
        if (status === "refused") {
          handleNoPreview();
        } else {
          setRefusedOn(null);

          if (step !== "leads") {
            goTo("leads");
          }
        }
      },
    });
  };

  const handleReviewed = () => {
    if (hasPreview(product)) {
      handleNext();
    } else {
      handleStartPreview();
    }
  };

  const notice = step === refusedOn ? NO_PREVIEW : null;

  const handleWebsiteRead = () => {
    setUnreadWebsite(product?.description === null ? product.website : null);
    handleNext();
  };

  const targetingStep = {
    ideas,
    onBack: handleBack,
    onSaved: handleNext,
    organizationId,
    product,
    progress,
    targeting,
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
    case "customer":
      return (
        <OnboardingCustomerStep
          onBack={handleBack}
          onFillIn={fillIn}
          organizationId={organizationId}
          product={product}
        />
      );
    case "titles":
      return <OnboardingTitlesStep {...targetingStep} />;
    case "companies":
      return <OnboardingCompaniesStep {...targetingStep} />;
    case "exclusions":
      return <OnboardingExclusionsStep {...targetingStep} />;
    case "signals":
      return <OnboardingSignalsStep {...targetingStep} />;
    case "keywords":
      return <OnboardingKeywordsStep {...targetingStep} />;
    case "competitors":
      return <OnboardingCompetitorsStep {...targetingStep} />;
    case "review":
      return (
        <OnboardingReviewStep
          {...targetingStep}
          isStarting={isStartingPreview}
          onSaved={handleReviewed}
        />
      );
    case "leads":
      return (
        <OnboardingLeadsStep
          isStarting={isStartingPreview}
          onBack={previous === null ? null : handleBack}
          onContinue={handleNext}
          onRetry={handleStartPreview}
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
          notice={notice}
          onSaved={() => goTo("payment")}
          organizationId={organizationId}
          organizationName={organizationName}
          progress={progress}
        />
      ) : (
        <OnboardingPaymentStep
          address={address}
          notice={notice}
          onActivationPending={onActivationPending}
          onEditAddress={handleBack}
          organizationId={organizationId}
          organizationName={organizationName}
          progress={progress}
        />
      );
  }
}
