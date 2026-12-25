"use client";

import { productLimits } from "@huglead/shared/constants";
import type { OwnAccounts } from "@huglead/shared/dtos";
import { Input, LabeledField } from "@huglead/ui";
import { useFormState } from "react-hook-form";
import { OptionalLabel } from "../../forms/OptionalLabel";
import type { CompanyProfileFieldsProps } from "./CompanyProfileFields";

interface AccountField {
  label: string;
  name: keyof OwnAccounts;
  placeholder: string;
}

const ACCOUNT_FIELDS: readonly AccountField[] = [
  {
    label: "Company LinkedIn",
    name: "companyLinkedinUrl",
    placeholder: "linkedin.com/company/acme",
  },
  { label: "Company X", name: "companyXHandle", placeholder: "@acme" },
  { label: "Your LinkedIn", name: "personalLinkedinUrl", placeholder: "linkedin.com/in/you" },
  { label: "Your X", name: "personalXHandle", placeholder: "@you" },
];

export function SocialAccountFields<Output>({
  control,
  register,
}: CompanyProfileFieldsProps<Output>) {
  const { errors } = useFormState({ control });

  return (
    <div className="grid gap-x-3.5 gap-y-4 min-[30rem]:grid-cols-2">
      {ACCOUNT_FIELDS.map(({ label, name, placeholder }) => (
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
        </LabeledField>
      ))}
    </div>
  );
}
