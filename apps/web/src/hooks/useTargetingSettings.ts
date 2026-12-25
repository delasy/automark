"use client";

import type { ProductDto } from "@huglead/shared/dtos";
import type { SyntheticEvent } from "react";
import { toast } from "sonner";
import { getErrorMessage } from "../lib/api-response";
import { hasTypedText, targetingChanges, type TargetingField } from "../lib/targeting-draft";
import { targetingEffects } from "../lib/targeting-effects";
import { SAVE_FAILED_TEXTS } from "./useProductForm";
import { useTargetingDraft, type TargetingForm } from "./useTargetingDraft";
import { useUnsavedChanges } from "./useUnsavedChanges";

interface UseTargetingSettingsOptions {
  canManage: boolean;
  fields: readonly TargetingField[];
  isLapsed: boolean;
  organizationId: string;
  product: ProductDto;
}

export interface TargetingSettings {
  effects: readonly string[];
  isUnsaved: boolean;
  save: (event: SyntheticEvent) => Promise<void>;
  targeting: TargetingForm;
}

export function useTargetingSettings({
  canManage,
  fields,
  isLapsed,
  organizationId,
  product,
}: Readonly<UseTargetingSettingsOptions>): TargetingSettings {
  const targeting = useTargetingDraft({ isReadOnly: !canManage, organizationId, product });
  const { draft, save: saveFields } = targeting;
  const changes = targetingChanges(product, draft, fields);
  const isUnsaved = changes !== null || hasTypedText(draft, fields);

  useUnsavedChanges(isUnsaved);

  const save = async (event: SyntheticEvent) => {
    event.preventDefault();

    try {
      if (await saveFields(fields)) {
        toast.success("Saved");
      }
    } catch (err) {
      toast.error(
        getErrorMessage(err, "Couldn't save your choices. Please try again.", SAVE_FAILED_TEXTS),
      );
    }
  };

  return {
    effects: targetingEffects({ changes, isLapsed, product }),
    isUnsaved,
    save,
    targeting,
  };
}
