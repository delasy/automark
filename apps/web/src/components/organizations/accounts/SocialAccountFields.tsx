"use client";

import { productLimits } from "@huglead/shared/constants";
import { Description, Input, LabeledField } from "@huglead/ui";
import type { FieldErrors, UseFormRegisterReturn } from "react-hook-form";
import type { AccountField, SocialAccountsFormValues } from "../../../lib/social-accounts-form";
import { OptionalLabel } from "../../forms/OptionalLabel";

interface SocialAccountFieldsProps {
  errors: FieldErrors<SocialAccountsFormValues>;
  fields: readonly AccountField[];
  register: (name: AccountField["name"]) => UseFormRegisterReturn;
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
