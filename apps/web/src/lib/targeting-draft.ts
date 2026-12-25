import {
  companySizes,
  companyTypes,
  industries,
  productLimits,
  targetLocations,
} from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";
import type { UpdateProductBody } from "@huglead/shared/validators";
import { buyingEvents } from "./buying-moments";
import { typedCompetitorProblem, withTypedCompetitor } from "./competitors";
import { addTypedValues, withTypedValues, type ValueLimits } from "./typed-values";

export const targetFields = [
  "targetTitles",
  "targetIndustries",
  "targetLocations",
  "targetCompanyTypes",
  "targetCompanySizes",
] as const;

export const targetingFields = [
  ...targetFields,
  "exclusions",
  "trackedEvents",
  "keywords",
  "competitors",
] as const;

export type TargetingField = (typeof targetingFields)[number];

export type Targeting = Required<Pick<UpdateProductBody, TargetingField>>;

export type TargetingChanges = Partial<Targeting>;

type StoredTargeting = Partial<Pick<ProductDto, TargetingField>>;

export const typedFieldLimits = {
  exclusions: { ...productLimits.exclusions, hasCompanyNames: true },
  keywords: productLimits.keywords,
  targetTitles: productLimits.targetTitles,
} as const satisfies Partial<Record<TargetingField, ValueLimits>>;

const typedFields = ["competitors", "exclusions", "keywords", "targetTitles"] as const;

export type TypedField = (typeof typedFields)[number];

export interface TargetingDraft {
  replaced?: Readonly<TargetingChanges>;
  typed: Readonly<Partial<Record<TypedField, string>>>;
  values: Readonly<TargetingChanges>;
}

export interface TypedProblem {
  field: TypedField;
  text: string;
}

export const EMPTY_TARGETING_DRAFT: TargetingDraft = { typed: {}, values: {} };

function known<Choice extends string>(
  options: readonly Choice[],
  stored: readonly string[] | undefined,
): Choice[] {
  const wanted = new Set(stored);
  return options.filter((option) => wanted.has(option));
}

export function storedTargeting(product: StoredTargeting | null): Targeting {
  return {
    targetTitles: product?.targetTitles ?? [],
    targetIndustries: known(industries, product?.targetIndustries),
    targetLocations: known(targetLocations, product?.targetLocations),
    targetCompanyTypes: known(companyTypes, product?.targetCompanyTypes),
    targetCompanySizes: known(companySizes, product?.targetCompanySizes),
    exclusions: product?.exclusions ?? [],
    trackedEvents: known(buyingEvents, product?.trackedEvents),
    keywords: product?.keywords ?? [],
    competitors: product?.competitors ?? [],
  };
}

export function hasTargets(targeting: TargetingChanges): boolean {
  return targetFields.some((field) => (targeting[field] ?? []).length > 0);
}

export function draftedTargeting(stored: Targeting, { values }: TargetingDraft): Targeting {
  return {
    targetTitles: values.targetTitles ?? stored.targetTitles,
    targetIndustries: values.targetIndustries ?? stored.targetIndustries,
    targetLocations: values.targetLocations ?? stored.targetLocations,
    targetCompanyTypes: values.targetCompanyTypes ?? stored.targetCompanyTypes,
    targetCompanySizes: values.targetCompanySizes ?? stored.targetCompanySizes,
    exclusions: values.exclusions ?? stored.exclusions,
    trackedEvents: values.trackedEvents ?? stored.trackedEvents,
    keywords: values.keywords ?? stored.keywords,
    competitors: values.competitors ?? stored.competitors,
  };
}

function withTyped(
  targeting: Targeting,
  { typed }: TargetingDraft,
  product: ProductDto | null,
): Targeting {
  const { exclusions, keywords, targetTitles } = typedFieldLimits;

  return {
    ...targeting,
    competitors: withTypedCompetitor(targeting.competitors, typed.competitors ?? "", product),
    exclusions: withTypedValues(targeting.exclusions, typed.exclusions ?? "", exclusions),
    keywords: withTypedValues(targeting.keywords, typed.keywords ?? "", keywords),
    targetTitles: withTypedValues(targeting.targetTitles, typed.targetTitles ?? "", targetTitles),
  };
}

function isSame(left: readonly unknown[], right: readonly unknown[]): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function targetingChanges(
  product: ProductDto | null,
  draft: TargetingDraft,
  fields: readonly TargetingField[],
  alwaysSaved: readonly TargetingField[] = [],
): TargetingChanges | null {
  const stored = storedTargeting(product);
  const wanted = withTyped(draftedTargeting(stored, draft), draft, product);
  const changed = new Set(
    fields.filter((field) => alwaysSaved.includes(field) || !isSame(wanted[field], stored[field])),
  );
  const changes: TargetingChanges = { ...wanted };

  for (const field of targetingFields) {
    if (!changed.has(field)) {
      changes[field] = undefined;
    }
  }

  return changed.size === 0 ? null : changes;
}

function isTypedField(field: TargetingField): field is TypedField {
  return typedFields.some((typedField) => typedField === field);
}

export function hasTypedText(
  { typed }: TargetingDraft,
  fields: readonly TargetingField[],
): boolean {
  return fields.some((field) => isTypedField(field) && (typed[field] ?? "").trim() !== "");
}

function problemOf(
  field: TypedField,
  text: string,
  targeting: Targeting,
  product: ProductDto | null,
): string | null {
  if (field === "competitors") {
    return typedCompetitorProblem(targeting.competitors, text, product);
  }

  const { notice, rest } = addTypedValues(targeting[field], text, typedFieldLimits[field]);
  return rest === "" ? null : notice;
}

export function typedProblem(
  product: ProductDto | null,
  draft: TargetingDraft,
  fields: readonly TargetingField[],
): TypedProblem | null {
  const targeting = draftedTargeting(storedTargeting(product), draft);

  for (const field of fields.filter(isTypedField)) {
    const text = problemOf(field, draft.typed[field] ?? "", targeting, product);

    if (text !== null) {
      return { field, text };
    }
  }

  return null;
}

export function withChanges(draft: TargetingDraft, changes: TargetingChanges): TargetingDraft {
  const values = { ...draft.values, ...changes };
  return hasTargets(values) ? { ...draft, values } : { typed: draft.typed, values };
}

export function withSuggestion(draft: TargetingDraft, targets: TargetingChanges): TargetingDraft {
  const {
    targetCompanySizes,
    targetCompanyTypes,
    targetIndustries,
    targetLocations,
    targetTitles,
  } = draft.values;

  return {
    ...draft,
    replaced: {
      targetTitles,
      targetIndustries,
      targetLocations,
      targetCompanyTypes,
      targetCompanySizes,
    },
    values: { ...draft.values, ...targets },
  };
}

export function withoutSuggestion({ replaced, typed, values }: TargetingDraft): TargetingDraft {
  return { typed, values: { ...values, ...replaced } };
}

export function withoutUnchanged(draft: TargetingDraft, stored: Targeting): TargetingDraft {
  const values = { ...draft.values };
  const repeated = targetingFields.filter((field) => {
    const value = values[field];
    return value !== undefined && isSame(value, stored[field]);
  });

  for (const field of repeated) {
    values[field] = undefined;
  }

  return repeated.length === 0 ? draft : { ...draft, values };
}

export function withoutSaved(
  draft: TargetingDraft,
  saved: TargetingDraft,
  fields: readonly TargetingField[],
): TargetingDraft {
  const typed = { ...draft.typed };
  const values = { ...draft.values };

  for (const field of fields) {
    if (values[field] === saved.values[field]) {
      values[field] = undefined;
    }

    if (isTypedField(field) && typed[field] === saved.typed[field]) {
      typed[field] = undefined;
    }
  }

  return { typed, values };
}

export function withoutFields(
  draft: TargetingDraft,
  fields: readonly TargetingField[],
): TargetingDraft {
  return withoutSaved(draft, draft, fields);
}
