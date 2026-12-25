"use client";

import { productLimits } from "@huglead/shared/constants";
import { Input, LabeledField, Select, Textarea } from "@huglead/ui";
import { Controller, useFormState, type UseFormReturn } from "react-hook-form";
import { industryOptions, type CompanyProfileFormValues } from "../../../lib/company-profile-form";
import { OptionalLabel } from "../../forms/OptionalLabel";
import { TextListField } from "../../forms/TextListField";

const FIELD_ID = {
  description: "company-description",
  industry: "company-industry",
  keyFeatures: "company-key-features",
  name: "company-name",
  socialProof: "company-social-proof",
} as const;

export type CompanyProfileFieldsProps<Output> = Readonly<
  Pick<UseFormReturn<CompanyProfileFormValues, unknown, Output>, "control" | "register">
>;

export function CompanyNameFields<Output>({
  control,
  register,
}: CompanyProfileFieldsProps<Output>) {
  const { errors } = useFormState({ control });

  return (
    <div className="grid gap-x-3.5 gap-y-4 min-[30rem]:grid-cols-2">
      <LabeledField error={errors.name?.message} htmlFor={FIELD_ID.name} label="Company name">
        <Input
          autoComplete="organization"
          id={FIELD_ID.name}
          maxLength={productLimits.name.MAX_LENGTH}
          size="roomy"
          type="text"
          {...register("name")}
        />
      </LabeledField>

      <LabeledField error={errors.industry?.message} htmlFor={FIELD_ID.industry} label="Industry">
        <Controller
          control={control}
          name="industry"
          render={({ field }) => (
            <Select
              id={FIELD_ID.industry}
              onValueChange={(industry) => field.onChange(industry ?? "")}
              options={industryOptions(field.value)}
              placeholder="Choose one"
              size="roomy"
              value={field.value === "" ? null : field.value}
            />
          )}
        />
      </LabeledField>
    </div>
  );
}

type CompanyDescriptionFieldProps<Output> = CompanyProfileFieldsProps<Output> &
  Readonly<{ rows: number }>;

export function CompanyDescriptionField<Output>({
  control,
  register,
  rows,
}: CompanyDescriptionFieldProps<Output>) {
  const { errors } = useFormState({ control });

  return (
    <LabeledField
      error={errors.description?.message}
      htmlFor={FIELD_ID.description}
      label="Description and value proposition"
    >
      <Textarea
        id={FIELD_ID.description}
        maxLength={productLimits.description.MAX_LENGTH}
        placeholder="What you sell, who it is for, and why they choose you"
        rows={rows}
        {...register("description")}
      />
    </LabeledField>
  );
}

export function CompanyProofFields<Output>({
  control,
}: Pick<CompanyProfileFieldsProps<Output>, "control">) {
  const { errors } = useFormState({ control });

  return (
    <>
      <Controller
        control={control}
        name="keyFeatures"
        render={({ field }) => (
          <TextListField
            error={errors.keyFeatures?.message}
            id={FIELD_ID.keyFeatures}
            itemName="key feature"
            items={field.value}
            label="Key features"
            limits={productLimits.keyFeatures}
            onChange={field.onChange}
            placeholder="Add a key feature"
            ref={field.ref}
          />
        )}
      />

      <Controller
        control={control}
        name="socialProof"
        render={({ field }) => (
          <TextListField
            error={errors.socialProof?.message}
            id={FIELD_ID.socialProof}
            itemName="social proof"
            items={field.value}
            label={<OptionalLabel>Social proof</OptionalLabel>}
            limits={productLimits.socialProof}
            onChange={field.onChange}
            placeholder="Add a customer, number or result"
            ref={field.ref}
          />
        )}
      />
    </>
  );
}
