"use client";

import { useProductForm } from "../../../hooks/useProductForm";
import {
  companyGoalsChangesSchema,
  toCompanyGoalsFormValues,
} from "../../../lib/company-goals-form";
import { saveHint } from "../../../lib/save-hint";
import { AccountSection } from "../../account/AccountSection";
import { ProductSettingsForm } from "../product/ProductSettingsForm";
import type { ProductSection } from "../product/ProductSettingsPage";
import { CampaignGoalFields, PainPointsField } from "./CompanyGoalsFields";

export function GoalsForm({
  canManage,
  isLapsed,
  organizationId,
  product,
}: Readonly<ProductSection>) {
  const { changed, form, isChanged, isSaving, save } = useProductForm({
    changesSchema: companyGoalsChangesSchema,
    failedText: "Couldn't save your goals. Please try again.",
    organizationId,
    product,
    toValues: toCompanyGoalsFormValues,
  });

  return (
    <ProductSettingsForm
      canManage={canManage}
      hint={isLapsed ? null : saveHint(changed, product)}
      isChanged={isChanged}
      isSaving={isSaving}
      onSave={save}
    >
      <AccountSection
        description="Your goal and tone shape the messages Huglead writes from now on."
        title="Messages"
      >
        <CampaignGoalFields control={form.control} />
      </AccountSection>
      <AccountSection description="Messages and searches use them." title="Pain points">
        <PainPointsField control={form.control} />
      </AccountSection>
    </ProductSettingsForm>
  );
}
