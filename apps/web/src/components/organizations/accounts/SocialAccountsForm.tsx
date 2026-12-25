"use client";

import { GlobeAltIcon } from "@heroicons/react/24/outline";
import { Button } from "@huglead/ui";
import { useFormState } from "react-hook-form";
import { useProductForm } from "../../../hooks/useProductForm";
import {
  accountNameList,
  foundAccounts,
  socialAccountsChangesSchema,
  toSocialAccountsFormValues,
} from "../../../lib/social-accounts-form";
import { AccountSection } from "../../account/AccountSection";
import { DraftNote } from "../product/DraftNote";
import { ProductSettingsForm } from "../product/ProductSettingsForm";
import type { ProductSection } from "../product/ProductSettingsPage";
import {
  companyAccountFields,
  personalAccountFields,
  SocialAccountFields,
} from "./SocialAccountFields";

export function SocialAccountsForm({
  canManage,
  organizationId,
  product,
}: Readonly<ProductSection>) {
  const { changed, fill, form, isChanged, isSaving, save } = useProductForm({
    changesSchema: socialAccountsChangesSchema,
    failedText: "Couldn't save your accounts. Please try again.",
    organizationId,
    product,
    toValues: toSocialAccountsFormValues,
  });
  const { control, register } = form;
  const { errors } = useFormState({ control });
  const found = foundAccounts(product, changed);

  return (
    <>
      {canManage && found !== null ? (
        <DraftNote
          action={
            <Button
              className="max-sm:w-full"
              onClick={() => fill(found)}
              size="sm"
              softDisabled={isSaving}
            >
              Fill in
            </Button>
          }
          icon={GlobeAltIcon}
          text={`Your website links to ${accountNameList(found)}. Huglead reads an account only after you save it.`}
        />
      ) : null}

      <ProductSettingsForm
        canManage={canManage}
        hint="Removing an account stops its searches. The leads you have stay."
        isChanged={isChanged}
        isSaving={isSaving}
        onSave={save}
      >
        <AccountSection
          description="People who engage with these accounts can become leads."
          title="Company"
        >
          <SocialAccountFields
            errors={errors}
            fields={companyAccountFields}
            register={register}
            saysWhatIsRead
          />
        </AccountSection>
        <AccountSection description="Yours, if you post there yourself." title="Personal">
          <SocialAccountFields
            errors={errors}
            fields={personalAccountFields}
            register={register}
            saysWhatIsRead
          />
        </AccountSection>
      </ProductSettingsForm>
    </>
  );
}
