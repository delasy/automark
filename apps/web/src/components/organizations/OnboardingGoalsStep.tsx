"use client";

import { Button } from "@huglead/ui";
import type { UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import { useUpdateProduct } from "../../hooks/useUpdateProduct";
import { getErrorMessage } from "../../lib/api-response";
import type { CompanyGoals, CompanyGoalsFormValues } from "../../lib/company-goals-form";
import type { OnboardingProgressState } from "../../lib/onboarding-progress";
import { CampaignGoalFields, PainPointsField } from "./goals/CompanyGoalsFields";
import { OnboardingStepShell } from "./OnboardingStepShell";

export type CompanyGoalsForm = UseFormReturn<CompanyGoalsFormValues, unknown, CompanyGoals>;

interface OnboardingGoalsStepProps {
  form: CompanyGoalsForm;
  onBack: () => void;
  onSaved: () => void;
  organizationId: string;
  progress: OnboardingProgressState | null;
}

export function OnboardingGoalsStep({
  form,
  onBack,
  onSaved,
  organizationId,
  progress,
}: Readonly<OnboardingGoalsStepProps>) {
  const { control, handleSubmit } = form;
  const updateProduct = useUpdateProduct();

  useOnboardingStepViewed("goals", organizationId);

  const onSubmit = handleSubmit(async (goals) => {
    try {
      await updateProduct.mutateAsync({ changes: goals, organizationId });
      onSaved();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't save your goals. Please try again."));
    }
  });

  return (
    <OnboardingStepShell
      back={{ label: "Back", onClick: onBack }}
      description="They shape the messages we write for you."
      heading="Goals"
      progress={progress}
      wide
    >
      <form className="flex flex-col gap-5" noValidate onSubmit={onSubmit}>
        <PainPointsField control={control} />
        <CampaignGoalFields control={control} />

        <Button className="mt-1 w-full" disabled={updateProduct.isPending} size="lg" type="submit">
          {updateProduct.isPending ? "Saving…" : "Continue"}
        </Button>
      </form>
    </OnboardingStepShell>
  );
}
