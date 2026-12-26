"use client";

import type { OnboardingStep } from "@huglead/shared/constants";
import type { BillingAddressDto, OrganizationDto, ProductDto } from "@huglead/shared/dtos";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useStopCustomer } from "../../hooks/useCustomerJob";
import { useFillsInCustomer } from "../../hooks/useFillsInCustomer";
import { useKeywordIdeas } from "../../hooks/useKeywordIdeas";
import { useOnboardingForms } from "../../hooks/useOnboardingForms";
import type { OnboardingStart } from "../../hooks/useOnboardingStart";
import { useOnboardingStep } from "../../hooks/useOnboardingStep";
import { useRefreshOrganizations } from "../../hooks/useOrganizations";
import { useStartPreview } from "../../hooks/useStartPreview";
import { useTargetingDraft } from "../../hooks/useTargetingDraft";
import { getErrorMessage } from "../../lib/api-response";
import { onboardingProgress } from "../../lib/onboarding-progress";
import {
  hasPreview,
  isWritingCustomer,
  onboardingStepsOf,
  stepAfter,
  stepBefore,
} from "../../lib/onboarding-steps";
import { stepHeadingId } from "./onboarding-step.constant";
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
const LEFT_UNSAVED =
  "The setup moved on, but what you changed isn't saved yet. Go back to save it.";

interface RefusedPreview {
  hadPreview: boolean;
  step: OnboardingStep;
}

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
  const [refusedOn, setRefusedOn] = useState<RefusedPreview | null>(null);
  const { fillIn, fillsInCustomer } = useFillsInCustomer(product);
  const facts = useMemo(
    () => ({ fillsInCustomer, hasAddress: address !== null, product }),
    [address, fillsInCustomer, product],
  );
  const targeting = useTargetingDraft({ organizationId, product });
  const { goals, profile } = useOnboardingForms({ organizationId, product });
  const refreshOrganizations = useRefreshOrganizations();
  const productName = product?.name;
  const knownName = useRef(productName);

  useEffect(() => {
    if (knownName.current !== productName) {
      knownName.current = productName;
      refreshOrganizations();
    }
  }, [productName, refreshOrganizations]);

  const handleFollowed = (left: OnboardingStep) => {
    refreshOrganizations();

    const edited = left === "profile" ? profile : left === "goals" ? goals : targeting;

    if (edited.isEdited) {
      toast.message(LEFT_UNSAVED, { id: LEFT_UNSAVED });
    }
  };

  const { goTo, isLed, step } = useOnboardingStep({
    facts,
    onFollowed: handleFollowed,
    organizationId,
    returnPath,
  });
  const shownStep = useRef(step);

  useEffect(() => {
    if (shownStep.current !== step) {
      shownStep.current = step;

      if (document.activeElement === document.body) {
        document.getElementById(stepHeadingId)?.focus({ preventScroll: true });
      }
    }
  }, [step]);

  const progress = onboardingProgress(step, onboardingStepsOf(product));
  const previous = stepBefore(step, product);
  const ideas = useKeywordIdeas(organizationId);
  const { mutate: stopCustomer } = useStopCustomer(organizationId);
  const { isPending: isStartingPreview, mutate: startPreview } = useStartPreview(organizationId);
  const isLeftRunning =
    step !== "customer" && product?.onboardingStep !== "customer" && isWritingCustomer(product);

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
    setRefusedOn({ hadPreview: hasPreview(product), step: next });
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

  const isRefused = step === refusedOn?.step && hasPreview(product) === refusedOn.hadPreview;
  const notice = isRefused ? NO_PREVIEW : null;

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
          form={profile.form}
          isPrefilled={product?.description != null}
          onBack={handleBack}
          onSaved={() => {
            profile.takeSaved();
            handleNext();
          }}
          organizationId={organizationId}
          progress={progress}
          unreadWebsite={product?.description === null ? unreadWebsite : null}
        />
      );
    case "goals":
      return (
        <OnboardingGoalsStep
          form={goals.form}
          onBack={handleBack}
          onSaved={() => {
            goals.takeSaved();
            handleNext();
          }}
          organizationId={organizationId}
          progress={progress}
        />
      );
    case "customer":
      return (
        <OnboardingCustomerStep
          isAskedFor={!isLed}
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
