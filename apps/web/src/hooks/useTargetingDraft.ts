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
  withChanges,
  withoutFields,
  withoutSaved,
  withoutSuggestion,
  withoutUnchanged,
  withSuggestion,
  type Targeting,
  type TargetingChanges,
  type TargetingDraft,
  type TargetingField,
  type TypedField,
  type TypedProblem,
} from "../lib/targeting-draft";
import { useUpdateProduct } from "./useUpdateProduct";

interface UseTargetingDraftOptions {
  isReadOnly?: boolean;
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
  draft: TargetingDraft;
  isEdited: boolean;
  isReadOnly: boolean;
  isSaving: boolean;
  problemOf: (field: TypedField) => TypedProblem | null;
  save: SaveFields;
  setTyped: (field: TypedField, text: string) => void;
  suggest: (targets: TargetingChanges) => void;
  typed: TargetingDraft["typed"];
  undoSuggestion: (() => void) | null;
  values: Targeting;
}

export function useTargetingDraft({
  isReadOnly = false,
  organizationId,
  product,
}: UseTargetingDraftOptions): TargetingForm {
  const [draft, setDraft] = useState(EMPTY_TARGETING_DRAFT);
  const [problem, setProblem] = useState<TypedProblem | null>(null);
  const { isPending, mutateAsync: updateProduct } = useUpdateProduct();
  const stored = useMemo(() => storedTargeting(product), [product]);

  const isOutdated = isReadingWebsite(product);
  const kept = isOutdated ? EMPTY_TARGETING_DRAFT : withoutUnchanged(draft, stored);

  if (kept !== draft) {
    setDraft(kept);
  }

  if (isOutdated && problem !== null) {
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
      setDraft((current) => withChanges(current, changes));
    },
    clear,
    draft,
    isEdited: targetingChanges(product, draft, targetingFields) !== null,
    isReadOnly,
    isSaving: isPending,
    problemOf: (field) => (problem?.field === field ? problem : null),
    save,
    setTyped: (field, text) => {
      setProblem(null);
      setDraft((current) => ({ ...current, typed: { ...current.typed, [field]: text } }));
    },
    suggest: (targets) => setDraft((current) => withSuggestion(current, targets)),
    typed: draft.typed,
    undoSuggestion: draft.replaced === undefined ? null : () => setDraft(withoutSuggestion),
    values: draftedTargeting(stored, draft),
  };
}
