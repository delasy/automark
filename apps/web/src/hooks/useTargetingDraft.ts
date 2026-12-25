"use client";

import type { ProductDto } from "@huglead/shared/dtos";
import { useMemo, useState } from "react";
import { isReadingWebsite } from "../lib/onboarding-steps";
import {
  draftedTargeting,
  EMPTY_TARGETING_DRAFT,
  storedTargeting,
  targetingChanges,
  withoutSaved,
  type Targeting,
  type TargetingChanges,
  type TargetingDraft,
  type TargetingField,
  type TypedField,
} from "../lib/targeting-draft";
import { useUpdateProduct } from "./useUpdateProduct";

interface UseTargetingDraftOptions {
  organizationId: string;
  product: ProductDto | null;
}

export interface TargetingForm {
  change: (changes: TargetingChanges) => void;
  isSaving: boolean;
  save: (fields: readonly TargetingField[]) => Promise<void>;
  setTyped: (field: TypedField, text: string) => void;
  typed: TargetingDraft["typed"];
  values: Targeting;
}

export function useTargetingDraft({
  organizationId,
  product,
}: UseTargetingDraftOptions): TargetingForm {
  const [draft, setDraft] = useState(EMPTY_TARGETING_DRAFT);
  const { isPending, mutateAsync: updateProduct } = useUpdateProduct();
  const stored = useMemo(() => storedTargeting(product), [product]);

  if (isReadingWebsite(product) && draft !== EMPTY_TARGETING_DRAFT) {
    setDraft(EMPTY_TARGETING_DRAFT);
  }

  const save = async (fields: readonly TargetingField[]) => {
    const changes = targetingChanges(stored, draft, fields);

    if (changes !== null) {
      await updateProduct({ changes, organizationId });
    }

    setDraft((current) => withoutSaved(current, draft, fields));
  };

  return {
    change: (changes) =>
      setDraft((current) => ({ ...current, values: { ...current.values, ...changes } })),
    isSaving: isPending,
    save,
    setTyped: (field, text) =>
      setDraft((current) => ({ ...current, typed: { ...current.typed, [field]: text } })),
    typed: draft.typed,
    values: draftedTargeting(stored, draft),
  };
}
