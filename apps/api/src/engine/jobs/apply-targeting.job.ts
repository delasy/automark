import { type Product, repositories } from "@huglead/db";
import { enqueue } from "../enqueue.js";
import { isSameSearch, type QueryDescription } from "../fingerprint.js";
import type { EngineMessageOf } from "../messages.js";
import { isEventSearch } from "../profile/buying-events.js";
import { addKeywordSearches } from "../profile/keyword-searches.js";
import {
  competitorKey,
  competitorSearches,
  isBuyerSearch,
  isChosenKeyword,
  liveOf,
  watchedCompetitor,
} from "../profile/searches.js";
import { signalSources, type SignalSources } from "../sources/registry.js";
import { subscribeProduct } from "../subscriptions.js";
import { bringBackLeads } from "../targeting/hidden-leads.js";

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

async function dropOutdated(product: Product, message: TargetingMessage): Promise<void> {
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

async function subscribeAdded(
  product: Product,
  message: TargetingMessage,
  sources: SignalSources,
): Promise<void> {
  const subscriptions = await repositories.productQuery.listByProductId(product.id);
  const live = liveOf(subscriptions);
  const searches = product.competitors
    .filter((competitor) => message.addedCompetitors.includes(competitorKey(competitor)))
    .flatMap(competitorSearches)
    .filter((search) => !live.some(({ query }) => isSameSearch(query, search)));

  for (const search of searches) {
    await subscribeProduct({ ...search, product }, new Date(), sources);
  }

  await addKeywordSearches(product, subscriptions, {
    addedAgain: { addedAt: new Date(message.changedAt), keywords: message.addedKeywords },
    sources,
  });
}

async function dropTakenBack(product: Product, message: TargetingMessage): Promise<void> {
  const current = await repositories.product.findById(product.id);

  if (current !== null && current.updatedAt > product.updatedAt) {
    await dropOutdated(current, {
      ...message,
      changedAt: new Date().toISOString(),
      haveTargetsChanged: false,
      removedCompetitors: message.addedCompetitors,
      removedKeywords: message.addedKeywords,
    });
  }
}

export async function applyTargetingJob(
  message: TargetingMessage,
  sources: SignalSources = signalSources,
): Promise<void> {
  const { haveTargetsChanged, productId } = message;
  const product = await repositories.product.findById(productId);

  if (product === null) {
    return;
  }

  await dropOutdated(product, message);
  await subscribeAdded(product, message, sources);
  await dropTakenBack(product, message);

  if (haveTargetsChanged) {
    await enqueue({ type: "events.plan", productId });
  }

  await bringBackLeads(productId);
}
