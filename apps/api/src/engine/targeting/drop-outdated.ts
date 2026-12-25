import { type Product, repositories } from "@huglead/db";
import { isSameSearch, type QueryDescription } from "../fingerprint.js";
import type { EngineMessageOf } from "../messages.js";
import { isEventSearch } from "../profile/buying-events.js";
import {
  competitorSearches,
  isBuyerSearch,
  isChosenKeyword,
  liveOf,
  watchedCompetitor,
} from "../profile/searches.js";

type TargetingMessage = EngineMessageOf<"targeting.apply">;

function isRemovedKeyword(
  product: Product,
  { removedKeywords }: TargetingMessage,
  search: QueryDescription,
): boolean {
  return (
    isBuyerSearch(search) &&
    isChosenKeyword({ keywords: removedKeywords }, search) &&
    !isChosenKeyword(product, search)
  );
}

function isRemovedCompetitor(
  { competitors }: Product,
  { removedCompetitors }: TargetingMessage,
  search: QueryDescription,
): boolean {
  const watched = watchedCompetitor({ query: search });

  return (
    watched !== null &&
    removedCompetitors.includes(watched) &&
    !competitors.flatMap(competitorSearches).some((wanted) => isSameSearch(wanted, search))
  );
}

function isOutdatedEvent(
  { trackedEvents }: Product,
  { haveTargetsChanged }: TargetingMessage,
  search: QueryDescription,
): boolean {
  const isPlannedFunding =
    trackedEvents !== null && search.source === "web" && search.kind === "funding";

  return haveTargetsChanged && (isEventSearch(search) || isPlannedFunding);
}

export async function dropOutdated(product: Product, message: TargetingMessage): Promise<void> {
  const { id: productId } = product;
  const changedAt = new Date(message.changedAt);
  const live = liveOf(await repositories.productQuery.listByProductId(productId));
  const outdated = live.filter(
    ({ query, subscribedAt }) =>
      subscribedAt < changedAt &&
      (isRemovedKeyword(product, message, query) ||
        isRemovedCompetitor(product, message, query) ||
        isOutdatedEvent(product, message, query)),
  );

  for (const { queryId } of outdated) {
    await repositories.productQuery.drop({ now: new Date(), productId, queryId });
  }
}
