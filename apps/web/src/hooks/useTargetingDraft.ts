"use client";

import type { ProductDto } from "@huglead/shared/dtos";
import { useMemo, useState } from "react";
import { isReadingWebsite } from "../lib/onboarding-steps";
import {
  draftedTargeting,
  EMPTY_TARGETING_DRAFT,
  storedTargeting,
  targetingChanges,
  targetingFields,
  typedProblem,
  withoutFields,
  withoutSaved,
  type Targeting,
  type TargetingChanges,
  type TargetingDraft,
  type TargetingField,
  type TypedField,
  type TypedProblem,
} from "../lib/targeting-draft";
import { useUpdateProduct } from "./useUpdateProduct";

interface UseTargetingDraftOptions {
  organizationId: string;
  product: ProductDto | null;
}

type SaveFields = (
  fields: readonly TargetingField[],
  alwaysSaved?: readonly TargetingField[],
) => Promise<boolean>;

export interface TargetingForm {
  change: (changes: TargetingChanges) => void;
  clear: (field: "keywords") => Promise<void>;
  isEdited: boolean;
  isSaving: boolean;
  problemOf: (field: TypedField) => TypedProblem | null;
  save: SaveFields;
  setTyped: (field: TypedField, text: string) => void;
  typed: TargetingDraft["typed"];
  values: Targeting;
}

export function useTargetingDraft({
  organizationId,
  product,
}: UseTargetingDraftOptions): TargetingForm {
  const [draft, setDraft] = useState(EMPTY_TARGETING_DRAFT);
  const [problem, setProblem] = useState<TypedProblem | null>(null);
  const { isPending, mutateAsync: updateProduct } = useUpdateProduct();
  const stored = useMemo(() => storedTargeting(product), [product]);

  if (isReadingWebsite(product) && draft !== EMPTY_TARGETING_DRAFT) {
    setDraft(EMPTY_TARGETING_DRAFT);
    setProblem(null);
  }

  const save: SaveFields = async (fields, alwaysSaved) => {
    const found = typedProblem(product, draft, fields);
    setProblem(found);

    if (found !== null) {
      return false;
    }

    const changes = targetingChanges(product, draft, fields, alwaysSaved);

    if (changes !== null) {
      await updateProduct({ changes, organizationId });
    }

    setDraft((current) => withoutSaved(current, draft, fields));
    return true;
  };

  const clear = async (field: "keywords") => {
    await updateProduct({ changes: { [field]: [] }, organizationId });
    setDraft((current) => withoutFields(current, [field]));
    setProblem(null);
  };

  return {
    change: (changes) => {
      setProblem(null);
      setDraft((current) => ({ ...current, values: { ...current.values, ...changes } }));
    },
    clear,
    isEdited: targetingChanges(product, draft, targetingFields) !== null,
    isSaving: isPending,
    problemOf: (field) => (problem?.field === field ? problem : null),
    save,
    setTyped: (field, text) => {
      setProblem(null);
      setDraft((current) => ({ ...current, typed: { ...current.typed, [field]: text } }));
    },
    typed: draft.typed,
    values: draftedTargeting(stored, draft),
  };
}
