"use client";

import { productLimits } from "@huglead/shared/constants";
import type { CampaignGoal, MessageTone } from "@huglead/shared/dtos";
import { Button, RadioCards, type RadioCardOption } from "@huglead/ui";
import { Controller, useFormState, type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import { useUpdateProduct } from "../../hooks/useUpdateProduct";
import { getErrorMessage } from "../../lib/api-response";
import type { CompanyGoals, CompanyGoalsFormValues } from "../../lib/company-goals-form";
import type { OnboardingProgressState } from "../../lib/onboarding-progress";
import { OptionalLabel } from "../forms/OptionalLabel";
import { TextListField } from "../forms/TextListField";
import { OnboardingStepShell } from "./OnboardingStepShell";

type OptionsOf<Value extends string> = readonly (RadioCardOption & { value: Value })[];

const GOALS: OptionsOf<CampaignGoal> = [
  {
    description: "Get people talking before you offer anything",
    label: "Start conversations",
    value: "conversations",
  },
  {
    description: "Ask for a meeting early",
    label: "Book calls or demos",
    value: "meetings",
  },
];

const TONES: OptionsOf<MessageTone> = [
  { description: "Formal, polished", label: "Professional", value: "professional" },
  { description: "Friendly, casual", label: "Conversational", value: "conversational" },
  { description: "Bold, confident", label: "Direct", value: "direct" },
];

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
  const { errors } = useFormState({ control });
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
        <Controller
          control={control}
          name="painPoints"
          render={({ field }) => (
            <TextListField
              error={errors.painPoints?.message}
              id="onboarding-pain-points"
              itemName="pain point"
              items={field.value}
              label={<OptionalLabel>Your customers' pain points</OptionalLabel>}
              limits={productLimits.painPoints}
              onChange={field.onChange}
              placeholder="Add a pain point"
              ref={field.ref}
            />
          )}
        />

        <Controller
          control={control}
          name="campaignGoal"
          render={({ field }) => (
            <RadioCards
              error={errors.campaignGoal?.message}
              label="Campaign goal"
              onValueChange={field.onChange}
              options={GOALS}
              value={field.value}
            />
          )}
        />

        <Controller
          control={control}
          name="tone"
          render={({ field }) => (
            <RadioCards
              className="sm:grid-cols-3"
              error={errors.tone?.message}
              label="Message tone"
              onValueChange={field.onChange}
              options={TONES}
              value={field.value}
            />
          )}
        />

        <Button className="mt-1 w-full" disabled={updateProduct.isPending} size="lg" type="submit">
          {updateProduct.isPending ? "Saving…" : "Continue"}
        </Button>
      </form>
    </OnboardingStepShell>
  );
}
