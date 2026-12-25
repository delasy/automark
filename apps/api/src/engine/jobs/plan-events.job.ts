import {
  type BuyingEvent,
  type Product,
  type ProductQueryWithQuery,
  repositories,
} from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { claimOnce, releaseClaim } from "../../lib/claims.js";
import { enqueue } from "../enqueue.js";
import type { QueryDescription } from "../fingerprint.js";
import type { EngineMessageOf } from "../messages.js";
import { isMissingKey, reportMissingKey } from "../missing-key.js";
import { eventsOf, isSearchWanted, missingEvents } from "../profile/buying-events.js";
import { planEventSearches } from "../profile/plan-events.js";
import { liveOf } from "../profile/searches.js";
import { signalSources, type SignalSources } from "../sources/registry.js";
import { subscribeProduct } from "../subscriptions.js";
import { haveSameTargets } from "../targeting/targets.js";

const CLAIM_TTL_MS = time.FIVE_MINUTES;
const CLAIMED_DELAY_SECONDS = time.ONE_MINUTE / time.ONE_SECOND;

interface TrackedProduct {
  live: ProductQueryWithQuery[];
  missing: BuyingEvent[];
  product: Product;
}

async function findTracked(productId: string): Promise<TrackedProduct | null> {
  const product = await repositories.product.findById(productId);

  if (product?.status !== "ready") {
    return null;
  }

  const live = liveOf(await repositories.productQuery.listByProductId(productId));
  return { live, missing: missingEvents(product, live), product };
}

async function planOrReportMissingKey({
  missing,
  product,
}: TrackedProduct): Promise<QueryDescription[]> {
  try {
    return await planEventSearches(product, missing);
  } catch (err) {
    if (!isMissingKey(err)) {
      throw err;
    }

    await reportMissingKey("OPENROUTER_API_KEY");
    return [];
  }
}

async function planAgainIfOutdated(planned: Product, queryIds: readonly string[]): Promise<void> {
  const { id: productId } = planned;
  const product = await repositories.product.findById(productId);

  if (product === null || haveSameTargets(product, planned)) {
    return;
  }

  for (const queryId of queryIds) {
    await repositories.productQuery.drop({ now: new Date(), productId, queryId });
  }

  await enqueue({ type: "events.plan", productId }, { delaySeconds: CLAIMED_DELAY_SECONDS });
}

async function matchSearches(productId: string, sources: SignalSources): Promise<void> {
  const tracked = await findTracked(productId);

  if (tracked === null) {
    return;
  }

  for (const { query, queryId } of tracked.live) {
    if (!isSearchWanted(tracked.product, query)) {
      await repositories.productQuery.drop({ now: new Date(), productId, queryId });
    }
  }

  if (tracked.missing.length === 0) {
    return;
  }

  const planned = await planOrReportMissingKey(tracked);
  const current = await findTracked(productId);

  if (current === null) {
    return;
  }

  const added: string[] = [];

  if (haveSameTargets(current.product, tracked.product)) {
    for (const search of planned) {
      if (eventsOf(search).some((event) => current.missing.includes(event))) {
        const { query } = await subscribeProduct(
          { ...search, product: current.product },
          new Date(),
          sources,
        );
        added.push(query.id);
      }
    }
  }

  await planAgainIfOutdated(tracked.product, added);
}

export async function planEventsJob(
  message: EngineMessageOf<"events.plan">,
  sources: SignalSources = signalSources,
): Promise<void> {
  const { productId } = message;
  const claimKey = `engine:plan-events:${productId}`;

  if (!(await claimOnce(claimKey, CLAIM_TTL_MS))) {
    await enqueue(message, { delaySeconds: CLAIMED_DELAY_SECONDS });
    return;
  }

  try {
    await matchSearches(productId, sources);
  } finally {
    await releaseClaim(claimKey);
  }
}
