import { buyingMoments } from "./buying-moments";
import type { Targeting, TargetingField } from "./targeting-draft";
import { companySizeLabel } from "./targeting-labels";

const FILTERS: ReadonlySet<TargetingField> = new Set([
  "targetTitles",
  "targetIndustries",
  "targetLocations",
  "targetCompanyTypes",
  "targetCompanySizes",
]);

function namesOf(targeting: Targeting, field: TargetingField): readonly string[] {
  switch (field) {
    case "competitors":
      return targeting.competitors.map(({ name }) => name);
    case "targetCompanySizes":
      return targeting.targetCompanySizes.map(companySizeLabel);
    case "trackedEvents":
      return targeting.trackedEvents.map((event) => buyingMoments[event].label);
    default:
      return targeting[field];
  }
}

export function targetingSummary(targeting: Targeting, field: TargetingField): string {
  const names = namesOf(targeting, field);
  const empty = FILTERS.has(field) ? "All" : "None";

  return names.length === 0 ? empty : names.join(" \u00b7 ");
}
