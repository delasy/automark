"use client";

import type { OnboardingStep } from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";
import { Button } from "@huglead/ui";
import type { ReactNode, SubmitEvent } from "react";
import { toast } from "sonner";
import type { KeywordIdeas } from "../../hooks/useKeywordIdeas";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import type { TargetingForm } from "../../hooks/useTargetingDraft";
import { getErrorMessage } from "../../lib/api-response";
import type { OnboardingProgressState } from "../../lib/onboarding-progress";
import type { TargetingField } from "../../lib/targeting-draft";
import { OnboardingStepShell } from "./OnboardingStepShell";

export interface OnboardingTargetingStepProps {
  ideas: KeywordIdeas;
  onBack: () => void;
  onSaved: () => void;
  organizationId: string;
  product: ProductDto | null;
  progress: OnboardingProgressState | null;
  targeting: TargetingForm;
}

interface OnboardingSkip {
  label: string;
  save: () => Promise<void>;
}

interface OnboardingTargetingStepFrameProps extends Omit<
  OnboardingTargetingStepProps,
  "ideas" | "product"
> {
  alwaysSaved?: readonly TargetingField[];
  children: ReactNode;
  description: string;
  fields: readonly TargetingField[];
  heading: string;
  pendingLabel?: string | null;
  skip?: OnboardingSkip;
  step: OnboardingStep;
  submitLabel?: string;
}

export function OnboardingTargetingStep({
  alwaysSaved,
  children,
  description,
  fields,
  heading,
  onBack,
  onSaved,
  organizationId,
  pendingLabel = null,
  progress,
  skip,
  step,
  submitLabel = "Continue",
  targeting,
}: Readonly<OnboardingTargetingStepFrameProps>) {
  const { isSaving, save } = targeting;
  const pending = isSaving ? "Saving\u2026" : pendingLabel;

  useOnboardingStepViewed(step, organizationId);

  const goOnAfter = async (saveChoices: () => Promise<boolean>) => {
    try {
      if (await saveChoices()) {
        onSaved();
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't save your choices. Please try again."));
    }
  };

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    void goOnAfter(() => save(fields, alwaysSaved));
  };

  return (
    <OnboardingStepShell
      back={{ label: "Back", onClick: onBack }}
      description={description}
      heading={heading}
      progress={progress}
      wide
    >
      <form className="flex flex-col gap-6" noValidate onSubmit={handleSubmit}>
        {children}
        <div className="flex flex-col gap-2">
          <Button className="w-full" disabled={pending !== null} size="lg" type="submit">
            {pending ?? submitLabel}
          </Button>
          {skip === undefined ? null : (
            <Button
              className="w-full"
              color="neutral"
              disabled={pending !== null}
              onClick={() => {
                void goOnAfter(async () => {
                  await skip.save();
                  return true;
                });
              }}
              size="lg"
              variant="plain"
            >
              {skip.label}
            </Button>
          )}
        </div>
      </form>
    </OnboardingStepShell>
  );
}
