"use client";

import { productLimits } from "@huglead/shared/constants";
import { Button, Input, LabeledField, Select, Textarea } from "@huglead/ui";
import { Controller, useFormState, type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import { useUpdateProduct } from "../../hooks/useUpdateProduct";
import { getErrorMessage } from "../../lib/api-response";
import {
  industryOptions,
  toCompanyProfileUpdate,
  websiteHost,
  type CompanyProfile,
  type CompanyProfileFormValues,
} from "../../lib/company-profile-form";
import type { OnboardingProgressState } from "../../lib/onboarding-progress";
import { OptionalLabel } from "../forms/OptionalLabel";
import { TextListField } from "../forms/TextListField";
import { Note } from "../Note";
import { OnboardingSocialAccounts } from "./OnboardingSocialAccounts";
import { OnboardingStepShell } from "./OnboardingStepShell";

const FIELD_ID = {
  description: "onboarding-description",
  industry: "onboarding-industry",
  keyFeatures: "onboarding-key-features",
  name: "onboarding-company-name",
  socialProof: "onboarding-social-proof",
} as const;

export type CompanyProfileForm = UseFormReturn<CompanyProfileFormValues, unknown, CompanyProfile>;

interface OnboardingProfileStepProps {
  form: CompanyProfileForm;
  isPrefilled: boolean;
  onBack: () => void;
  onSaved: () => void;
  organizationId: string;
  progress: OnboardingProgressState | null;
  unreadWebsite: string | null;
}

export function OnboardingProfileStep({
  form,
  isPrefilled,
  onBack,
  onSaved,
  organizationId,
  progress,
  unreadWebsite,
}: Readonly<OnboardingProfileStepProps>) {
  const { control, handleSubmit, register } = form;
  const { errors } = useFormState({ control });
  const updateProduct = useUpdateProduct();

  useOnboardingStepViewed("profile", organizationId);

  const onSubmit = handleSubmit(async (profile) => {
    try {
      await updateProduct.mutateAsync({ changes: toCompanyProfileUpdate(profile), organizationId });
      onSaved();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't save your company profile. Please try again."));
    }
  });

  return (
    <OnboardingStepShell
      back={{ label: "Back", onClick: onBack }}
      description="We use it to find your leads and to write your messages."
      heading={isPrefilled ? "Check your company profile" : "Describe your company"}
      progress={progress}
      wide
    >
      <form className="flex flex-col gap-4" noValidate onSubmit={onSubmit}>
        {unreadWebsite === null ? null : (
          <Note role="alert" tone="warning">
            We couldn't write a profile from {websiteHost(unreadWebsite)}. Fill it in yourself, or
            go back to try again.
          </Note>
        )}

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

          <LabeledField
            error={errors.industry?.message}
            htmlFor={FIELD_ID.industry}
            label="Industry"
          >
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

        <LabeledField
          error={errors.description?.message}
          htmlFor={FIELD_ID.description}
          label="Description and value proposition"
        >
          <Textarea
            id={FIELD_ID.description}
            maxLength={productLimits.description.MAX_LENGTH}
            placeholder="What you sell, who it is for, and why they choose you"
            rows={5}
            {...register("description")}
          />
        </LabeledField>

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

        <OnboardingSocialAccounts errors={errors} register={register} />

        <Button
          className="mt-1.5 w-full"
          disabled={updateProduct.isPending}
          size="lg"
          type="submit"
        >
          {updateProduct.isPending ? "Saving…" : "Continue"}
        </Button>
      </form>
    </OnboardingStepShell>
  );
}
