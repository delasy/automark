import { type Product, repositories } from "@huglead/db";
import { enqueue } from "../enqueue.js";
import { isSameSearch } from "../fingerprint.js";
import type { EngineMessageOf } from "../messages.js";
import { addKeywordSearches } from "../profile/keyword-searches.js";
import { competitorKey, competitorSearches, liveOf } from "../profile/searches.js";
import { signalSources, type SignalSources } from "../sources/registry.js";
import { subscribeProduct } from "../subscriptions.js";
import { dropOutdated } from "../targeting/drop-outdated.js";
import { bringBackLeads } from "../targeting/hidden-leads.js";

type TargetingMessage = EngineMessageOf<"targeting.apply">;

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
