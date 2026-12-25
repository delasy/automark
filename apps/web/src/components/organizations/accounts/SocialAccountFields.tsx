"use client";

import { productLimits } from "@huglead/shared/constants";
import { Description, Input, LabeledField } from "@huglead/ui";
import type { FieldErrors, UseFormRegisterReturn } from "react-hook-form";
import type { SocialAccountsFormValues } from "../../../lib/social-accounts-form";
import { OptionalLabel } from "../../forms/OptionalLabel";

type AccountName = keyof SocialAccountsFormValues;

interface AccountField {
  label: string;
  name: AccountName;
  placeholder: string;
  readsText: string;
}

const ON_X = "Replies, mentions and new followers";

export const companyAccountFields: readonly AccountField[] = [
  {
    label: "Company LinkedIn",
    name: "companyLinkedinUrl",
    placeholder: "linkedin.com/company/acme",
    readsText: "Comments and reactions on its posts, and up to 50 followers a month",
  },
  { label: "Company X", name: "companyXHandle", placeholder: "@acme", readsText: ON_X },
];

export const personalAccountFields: readonly AccountField[] = [
  {
    label: "Your LinkedIn",
    name: "personalLinkedinUrl",
    placeholder: "linkedin.com/in/you",
    readsText: "Comments and reactions on your posts",
  },
  { label: "Your X", name: "personalXHandle", placeholder: "@you", readsText: ON_X },
];

interface SocialAccountFieldsProps {
  errors: FieldErrors<SocialAccountsFormValues>;
  fields: readonly AccountField[];
  register: (name: AccountName) => UseFormRegisterReturn;
  saysWhatIsRead?: boolean;
}

export function SocialAccountFields({
  errors,
  fields,
  register,
  saysWhatIsRead = false,
}: Readonly<SocialAccountFieldsProps>) {
  return (
    <div className="grid gap-x-3.5 gap-y-4 min-[30rem]:grid-cols-2">
      {fields.map(({ label, name, placeholder, readsText }) => (
        <LabeledField
          error={errors[name]?.message}
          htmlFor={`company-${name}`}
          key={name}
          label={<OptionalLabel>{label}</OptionalLabel>}
        >
          <Input
            autoCapitalize="none"
            id={`company-${name}`}
            maxLength={productLimits.account.MAX_LENGTH}
            placeholder={placeholder}
            size="roomy"
            spellCheck={false}
            type="text"
            {...register(name)}
          />
          {saysWhatIsRead ? <Description>{readsText}</Description> : null}
        </LabeledField>
      ))}
    </div>
  );
}
