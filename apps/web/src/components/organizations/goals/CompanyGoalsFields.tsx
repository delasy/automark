"use client";

import { productLimits } from "@huglead/shared/constants";
import type { CampaignGoal, MessageTone } from "@huglead/shared/dtos";
import { RadioCards, type RadioCardOption } from "@huglead/ui";
import { Controller, useFormState, type Control } from "react-hook-form";
import type { CompanyGoalsFormValues } from "../../../lib/company-goals-form";
import { OptionalLabel } from "../../forms/OptionalLabel";
import { TextListField } from "../../forms/TextListField";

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

interface CompanyGoalsFieldsProps<Output> {
  control: Control<CompanyGoalsFormValues, unknown, Output>;
}

export function PainPointsField<Output>({ control }: Readonly<CompanyGoalsFieldsProps<Output>>) {
  const { errors } = useFormState({ control });

  return (
    <Controller
      control={control}
      name="painPoints"
      render={({ field }) => (
        <TextListField
          error={errors.painPoints?.message}
          id="company-pain-points"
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
  );
}

export function CampaignGoalFields<Output>({ control }: Readonly<CompanyGoalsFieldsProps<Output>>) {
  const { errors } = useFormState({ control });

  return (
    <>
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
    </>
  );
}
