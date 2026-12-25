"use client";

import { useTargetingSettings } from "../../../hooks/useTargetingSettings";
import { useTargetingSuggestion } from "../../../hooks/useTargetingSuggestion";
import { hasTargets, storedTargeting, targetFields } from "../../../lib/targeting-draft";
import { isProfileWritten } from "../../../lib/targeting-suggestion";
import { AccountSection } from "../../account/AccountSection";
import type { ProductSection } from "../product/ProductSettingsPage";
import { ExclusionsField } from "./ExclusionsField";
import { TargetCompanySizesField } from "./TargetCompanySizesField";
import { TargetCompanyTypesField } from "./TargetCompanyTypesField";
import { TargetIndustriesField } from "./TargetIndustriesField";
import { TargetingFormFrame } from "./TargetingFormFrame";
import { TargetingSuggestionPanel } from "./TargetingSuggestionPanel";
import { TargetLocationsField } from "./TargetLocationsField";
import { TargetTitlesField } from "./TargetTitlesField";

const FIELDS = [...targetFields, "exclusions"] as const;

export function TargetingPageForm(section: Readonly<ProductSection>) {
  const { canManage, isLapsed, organizationId, product } = section;
  const {
    data: answer,
    isError,
    isPending: isAsking,
    mutate,
  } = useTargetingSuggestion(organizationId);

  const settings = useTargetingSettings({ ...section, fields: FIELDS });
  const { targeting } = settings;
  const { isSaving, suggest, undoSuggestion, values } = targeting;
  const isFirstChoice = !hasTargets(storedTargeting(product));
  const isPanelNeeded = isAsking || undoSuggestion !== null || !hasTargets(values);
  const refusal = answer?.status === "refused" ? answer.reason : isError ? "unavailable" : null;

  const handleAsk = () => {
    if (!isAsking && !isSaving) {
      mutate(undefined, {
        onSuccess: (suggestion) => {
          if (suggestion.status === "written") {
            suggest(suggestion.targets);
          }
        },
      });
    }
  };

  return (
    <>
      {canManage && !isLapsed && isFirstChoice && isPanelNeeded ? (
        <TargetingSuggestionPanel
          isAsking={isAsking}
          isProfileWritten={isProfileWritten(product)}
          isSaving={isSaving}
          onAsk={handleAsk}
          onUndo={undoSuggestion}
          refusal={refusal}
        />
      ) : null}

      <TargetingFormFrame canManage={canManage} isLocked={isAsking} settings={settings}>
        <AccountSection
          description="Similar titles count too, so a few are enough."
          title="Who to look for"
        >
          <TargetTitlesField targeting={targeting} />
          <TargetIndustriesField targeting={targeting} />
          <TargetLocationsField targeting={targeting} />
        </AccountSection>
        <AccountSection
          description="Leave a group on All when it doesn't matter."
          title="Companies"
        >
          <TargetCompanyTypesField targeting={targeting} />
          <TargetCompanySizesField targeting={targeting} />
        </AccountSection>
        <AccountSection
          description="Posts and people that mention these are skipped."
          title="Who to skip"
        >
          <ExclusionsField targeting={targeting} />
        </AccountSection>
      </TargetingFormFrame>
    </>
  );
}
