"use client";

import { useState } from "react";
import { useProductForm } from "../../../hooks/useProductForm";
import { useProfileDraft } from "../../../hooks/useProfileDraft";
import {
  companyProfileChangesSchema,
  toSavedProfileFormValues,
} from "../../../lib/company-profile-form";
import { draftedFields, type DraftedFields } from "../../../lib/profile-draft";
import { saveHint } from "../../../lib/save-hint";
import { AccountSection } from "../../account/AccountSection";
import { ProductSettingsForm } from "../product/ProductSettingsForm";
import type { ProductSection } from "../product/ProductSettingsPage";
import {
  CompanyDescriptionField,
  CompanyNameFields,
  CompanyProofFields,
} from "./CompanyProfileFields";
import { ProfileDraftPanel } from "./ProfileDraftPanel";
import { SocialAccountFields } from "./SocialAccountFields";

export function CompanyProfileForm({
  canManage,
  isLapsed,
  organizationId,
  product,
}: Readonly<ProductSection>) {
  const [before, setBefore] = useState<DraftedFields | null>(null);
  const {
    data: answer,
    isError,
    isPending: isWriting,
    mutate,
    reset,
  } = useProfileDraft(organizationId);

  const forgetDraft = () => {
    setBefore(null);
    reset();
  };

  const { changed, fill, form, isChanged, isSaving, save } = useProductForm({
    changesSchema: companyProfileChangesSchema,
    failedText: "Couldn't save your company profile. Please try again.",
    onSaved: forgetDraft,
    organizationId,
    product,
    toValues: toSavedProfileFormValues,
  });
  const { control, getValues, register } = form;
  const refusal = answer?.status === "refused" ? answer.reason : isError ? "unavailable" : null;

  const handleWrite = () => {
    if (isWriting || isSaving) {
      return;
    }

    const { description, industry, keyFeatures, socialProof } = getValues();
    const held = { description, industry, keyFeatures, socialProof };

    mutate(
      { description: description.trim() === "" ? null : description },
      {
        onSuccess: (written) => {
          if (written.status === "written") {
            setBefore(held);
            fill(draftedFields(held, written.draft));
          }
        },
      },
    );
  };

  const handleUndo = (held: DraftedFields) => {
    fill(held);
    forgetDraft();
  };

  return (
    <>
      {canManage && !isLapsed ? (
        <ProfileDraftPanel
          isMissing={product.description === null}
          isSaving={isSaving}
          isWriting={isWriting}
          onUndo={before === null ? null : () => handleUndo(before)}
          onWrite={handleWrite}
          refusal={refusal}
          website={product.website}
        />
      ) : null}

      <ProductSettingsForm
        canManage={canManage}
        hint={isLapsed ? null : saveHint(changed, product)}
        isChanged={isChanged}
        isLocked={isWriting}
        isSaving={isSaving}
        onSave={save}
      >
        <AccountSection
          description="Huglead scores leads and writes messages with this."
          title="What you sell"
        >
          <CompanyDescriptionField control={control} register={register} rows={9} />
          <CompanyProofFields control={control} />
        </AccountSection>
        <AccountSection title="Company">
          <CompanyNameFields control={control} register={register} />
        </AccountSection>
        <AccountSection title="Social accounts">
          <SocialAccountFields control={control} register={register} />
        </AccountSection>
      </ProductSettingsForm>
    </>
  );
}
