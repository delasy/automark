"use client";

import { Button, Text } from "@huglead/ui";
import { useFormState, type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import { useUpdateProduct } from "../../hooks/useUpdateProduct";
import { getErrorMessage } from "../../lib/api-response";
import {
  toCompanyProfileUpdate,
  websiteHost,
  type CompanyProfile,
  type CompanyProfileFormValues,
} from "../../lib/company-profile-form";
import type { OnboardingProgressState } from "../../lib/onboarding-progress";
import { companyAccountFields, personalAccountFields } from "../../lib/social-accounts-form";
import { Note } from "../Note";
import { SocialAccountFields } from "./accounts/SocialAccountFields";
import { OnboardingStepShell } from "./OnboardingStepShell";
import {
  CompanyDescriptionField,
  CompanyNameFields,
  CompanyProofFields,
} from "./profile/CompanyProfileFields";

export type CompanyProfileForm = UseFormReturn<CompanyProfileFormValues, unknown, CompanyProfile>;

const SOCIAL_ACCOUNTS = [...companyAccountFields, ...personalAccountFields];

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

        <CompanyNameFields control={control} register={register} />
        <CompanyDescriptionField control={control} register={register} rows={5} />
        <CompanyProofFields control={control} />
        <SocialAccountFields errors={errors} fields={SOCIAL_ACCOUNTS} register={register} />
        <Text className="text-dense/4.5 text-fg-muted">
          People who engage with these accounts can become leads. Huglead reads only the accounts
          you keep here.
        </Text>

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
