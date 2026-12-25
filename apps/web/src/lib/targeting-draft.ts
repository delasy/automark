import {
  companySizes,
  companyTypes,
  industries,
  productLimits,
  targetLocations,
} from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";
import type { UpdateProductBody } from "@huglead/shared/validators";
import { withTypedValues, type ValueLimits } from "./typed-values";

const targetingFields = [
  "targetTitles",
  "targetIndustries",
  "targetLocations",
  "targetCompanyTypes",
  "targetCompanySizes",
  "exclusions",
] as const;

export type TargetingField = (typeof targetingFields)[number];

export type Targeting = Required<Pick<UpdateProductBody, TargetingField>>;

export type TargetingChanges = Partial<Targeting>;

export const typedFieldLimits = {
  exclusions: { ...productLimits.exclusions, hasCompanyNames: true },
  targetTitles: productLimits.targetTitles,
} as const satisfies Partial<Record<TargetingField, ValueLimits>>;

export type TypedField = keyof typeof typedFieldLimits;

export interface TargetingDraft {
  typed: Readonly<Partial<Record<TypedField, string>>>;
  values: Readonly<TargetingChanges>;
}

export const EMPTY_TARGETING_DRAFT: TargetingDraft = { typed: {}, values: {} };

function known<Choice extends string>(
  options: readonly Choice[],
  stored: readonly string[] | undefined,
): Choice[] {
  const wanted = new Set(stored);
  return options.filter((option) => wanted.has(option));
}

export function storedTargeting(product: ProductDto | null): Targeting {
  return {
    targetTitles: product?.targetTitles ?? [],
    targetIndustries: known(industries, product?.targetIndustries),
    targetLocations: known(targetLocations, product?.targetLocations),
    targetCompanyTypes: known(companyTypes, product?.targetCompanyTypes),
    targetCompanySizes: known(companySizes, product?.targetCompanySizes),
    exclusions: product?.exclusions ?? [],
  };
}

export function draftedTargeting(stored: Targeting, { values }: TargetingDraft): Targeting {
  return {
    targetTitles: values.targetTitles ?? stored.targetTitles,
    targetIndustries: values.targetIndustries ?? stored.targetIndustries,
    targetLocations: values.targetLocations ?? stored.targetLocations,
    targetCompanyTypes: values.targetCompanyTypes ?? stored.targetCompanyTypes,
    targetCompanySizes: values.targetCompanySizes ?? stored.targetCompanySizes,
    exclusions: values.exclusions ?? stored.exclusions,
  };
}

function withTyped(targeting: Targeting, { typed }: TargetingDraft): Targeting {
  const { exclusions, targetTitles } = typedFieldLimits;

  return {
    ...targeting,
    exclusions: withTypedValues(targeting.exclusions, typed.exclusions ?? "", exclusions),
    targetTitles: withTypedValues(targeting.targetTitles, typed.targetTitles ?? "", targetTitles),
  };
}

function isSame(left: readonly unknown[], right: readonly unknown[]): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function targetingChanges(
  stored: Targeting,
  draft: TargetingDraft,
  fields: readonly TargetingField[],
): TargetingChanges | null {
  const wanted = withTyped(draftedTargeting(stored, draft), draft);
  const changed = fields.filter((field) => !isSame(wanted[field], stored[field]));
  const changes: TargetingChanges = { ...wanted };

  for (const field of targetingFields) {
    if (!changed.includes(field)) {
      changes[field] = undefined;
    }
  }

  return changed.length === 0 ? null : changes;
}

function isTypedField(field: TargetingField): field is TypedField {
  return field in typedFieldLimits;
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
