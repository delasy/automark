import type { Product } from "@huglead/db";

export type Targets = Pick<
  Product,
  | "targetCompanySizes"
  | "targetCompanyTypes"
  | "targetIndustries"
  | "targetLocations"
  | "targetTitles"
>;

export function targetLists(targets: Targets) {
  return {
    titles: targets.targetTitles,
    industries: targets.targetIndustries,
    locations: targets.targetLocations,
    company_types: targets.targetCompanyTypes,
    company_sizes: targets.targetCompanySizes,
  };
}

export function hasTargets(targets: Targets): boolean {
  return Object.values(targetLists(targets)).some((list) => list.length > 0);
}

export function filledTargets(targets: Targets): Partial<ReturnType<typeof targetLists>> {
  const lists = Object.entries(targetLists(targets));
  return Object.fromEntries(lists.filter(([, list]) => list.length > 0));
}

export function haveSameTargets(left: Targets, right: Targets): boolean {
  return JSON.stringify(targetLists(left)) === JSON.stringify(targetLists(right));
}
