import { isOnboarding, type Product, repositories } from "@huglead/db";
import { enqueue } from "../enqueue.js";
import { isSameSearch } from "../fingerprint.js";
import type { EngineMessageOf } from "../messages.js";
import { competitorKey, competitorSearches } from "../profile/searches.js";
import { hasTargets, haveSameTargets } from "./targets.js";

type Competitors = Product["competitors"];
type TargetingMessage = EngineMessageOf<"targeting.apply">;

function without(left: readonly string[], right: readonly string[]): string[] {
  return left.filter((item) => !right.includes(item));
}

function watchedOnlyIn(left: Competitors, right: Competitors): string[] {
  const others = right.flatMap(competitorSearches);

  return left
    .filter((competitor) =>
      competitorSearches(competitor).some(
        (search) => !others.some((other) => isSameSearch(search, other)),
      ),
    )
    .map(competitorKey);
}

function changeOf(before: Product, after: Product): TargetingMessage | null {
  const haveTargetsChanged = !haveSameTargets(before, after);
  const haveExclusionsChanged =
    hasTargets(after) && before.exclusions.join("\n") !== after.exclusions.join("\n");
  const lists = {
    addedCompetitors: watchedOnlyIn(after.competitors, before.competitors),
    addedKeywords: without(after.keywords, before.keywords),
    removedCompetitors: watchedOnlyIn(before.competitors, after.competitors),
    removedKeywords: without(before.keywords, after.keywords),
  };
  const isChanged =
    haveTargetsChanged ||
    haveExclusionsChanged ||
    Object.values(lists).some((list) => list.length > 0);

  return isChanged
    ? {
        ...lists,
        type: "targeting.apply",
        productId: after.id,
        changedAt: after.updatedAt.toISOString(),
        haveTargetsChanged,
      }
    : null;
}

export async function sendTargetingChange(before: Product, after: Product): Promise<void> {
  const message = isOnboarding(before) ? null : changeOf(before, after);

  if (message === null) {
    return;
  }

  try {
    await enqueue(message);
  } catch (err) {
    const {
      competitors,
      exclusions,
      keywords,
      targetCompanySizes,
      targetCompanyTypes,
      targetIndustries,
      targetLocations,
      targetTitles,
    } = before;
    await repositories.product.updateIfUnchanged(after, {
      competitors,
      exclusions,
      keywords,
      targetCompanySizes,
      targetCompanyTypes,
      targetIndustries,
      targetLocations,
      targetTitles,
    });
    throw err;
  }
}
