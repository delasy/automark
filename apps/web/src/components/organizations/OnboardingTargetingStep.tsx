"use client";

import type { OnboardingStep } from "@huglead/shared/constants";
import { Button } from "@huglead/ui";
import type { ReactNode, SubmitEvent } from "react";
import { toast } from "sonner";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import type { TargetingForm } from "../../hooks/useTargetingDraft";
import { getErrorMessage } from "../../lib/api-response";
import type { OnboardingProgressState } from "../../lib/onboarding-progress";
import type { TargetingField } from "../../lib/targeting-draft";
import { OnboardingStepShell } from "./OnboardingStepShell";

export interface OnboardingTargetingStepProps {
  onBack: () => void;
  onSaved: () => void;
  organizationId: string;
  progress: OnboardingProgressState | null;
  targeting: TargetingForm;
}

interface OnboardingTargetingStepFrameProps extends OnboardingTargetingStepProps {
  children: ReactNode;
  description: string;
  fields: readonly TargetingField[];
  heading: string;
  step: OnboardingStep;
}

export function OnboardingTargetingStep({
  children,
  description,
  fields,
  heading,
  onBack,
  onSaved,
  organizationId,
  progress,
  step,
  targeting,
}: Readonly<OnboardingTargetingStepFrameProps>) {
  const { isSaving, save } = targeting;

  useOnboardingStepViewed(step, organizationId);

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    try {
      await save(fields);
      onSaved();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't save your choices. Please try again."));
    }
  };

  return (
    <OnboardingStepShell
      back={{ label: "Back", onClick: onBack }}
      description={description}
      heading={heading}
      progress={progress}
      wide
    >
      <form
        className="flex flex-col gap-6"
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
      >
        {children}
        <Button className="w-full" disabled={isSaving} size="lg" type="submit">
          {isSaving ? "Saving\u2026" : "Continue"}
        </Button>
      </form>
    </OnboardingStepShell>
  );
}
