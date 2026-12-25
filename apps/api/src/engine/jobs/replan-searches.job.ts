import { type Product, type ProductQueryWithQuery, repositories } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { claimOnce, releaseClaim } from "../../lib/claims.js";
import { engineConstants } from "../constants.js";
import { enqueue } from "../enqueue.js";
import type { EngineMessageOf } from "../messages.js";
import { isMissingKey, reportMissingKey } from "../missing-key.js";
import { isBuildStalled } from "../profile/build-stalled.js";
import { planSearches } from "../profile/plan-searches.js";
import {
  type BuyerSource,
  isBuyerSearch,
  isChosenKeyword,
  liveOf,
  markDropped,
  type SearchMix,
} from "../profile/searches.js";
import { writeProfile } from "../profile/write-profile.js";
import { swapOneForOne } from "../swap-searches.js";
import {
  customerOwedSince,
  endReplanSession,
  isReplanned,
  markReplanned,
  settleCustomer,
  takeReplanPlace,
} from "../targeting/replan-claims.js";
import { isPlanOutdated } from "../targeting/send-change.js";

type ReplanMessage = EngineMessageOf<"searches.replan">;

const { sessionMs, waitForPlaceMs } = engineConstants.searchReplans;
const RUN_TTL_MS = time.TEN_MINUTES;

async function tryAgainIn(ms: number, message: ReplanMessage): Promise<void> {
  await enqueue(message, { delaySeconds: ms / time.ONE_SECOND });
}

function isReplaceable(
  product: Product,
  { leadCount, origin, query }: ProductQueryWithQuery,
): boolean {
  return (
    origin === "planned" &&
    leadCount === 0 &&
    isBuyerSearch(query) &&
    !isChosenKeyword(product, query)
  );
}

function roomForAsMany(live: readonly ProductQueryWithQuery[]): SearchMix {
  const countOn = (source: BuyerSource) =>
    live.filter(({ query }) => isBuyerSearch(query) && query.source === source).length;

  return {
    reddit: countOn("reddit"),
    x: countOn("x"),
    linkedin: countOn("linkedin"),
    web: 0,
    competitor: 0,
    followers: 0,
  };
}

async function rewriteIfOwed(product: Product, owedSince: string | null): Promise<Product> {
  if (owedSince === null) {
    return product;
  }

  const { description, id: productId } = product;
  const profile = description === null ? null : await writeProfile(product, null);
  const written =
    profile === null
      ? product
      : await repositories.product.updateIfUnchanged(product, {
          icp: profile.icp,
          offer: profile.offer,
        });

  if (written === null) {
    throw new Error(`Product ${productId} changed while its offer was written again`);
  }

  await settleCustomer(productId, owedSince);
  return written;
}

async function replaceSearches(
  product: Product,
  subscriptions: readonly ProductQueryWithQuery[],
  old: readonly ProductQueryWithQuery[],
  startedAt: Date,
): Promise<void> {
  const planned = await planSearches(
    product,
    markDropped(subscriptions, new Set(old.map(({ queryId }) => queryId)), startedAt),
    roomForAsMany(liveOf(subscriptions)),
  );
  const current = await repositories.product.findById(product.id);

  if (current?.status !== "ready" || isPlanOutdated(product, current)) {
    return;
  }

  await swapOneForOne({
    old: old
      .filter((search) => isReplaceable(current, search))
      .map(({ gradedCount, query: { source }, queryId }) => ({ gradedCount, queryId, source })),
    planned,
    product,
    replacements: new Map(),
    subscribedAt: startedAt,
  });
}

async function replan(message: ReplanMessage): Promise<void> {
  const { productId } = message;
  const startedAt = new Date();
  const changedAt = new Date(message.changedAt);
  const found = await repositories.product.findById(productId);

  if (found?.status === "building" && !isBuildStalled(found)) {
    await tryAgainIn(sessionMs, message);
    return;
  }

  if (found?.status !== "ready") {
    return;
  }

  const owedSince = await customerOwedSince(productId);
  const subscriptions = await repositories.productQuery.listByProductId(productId);
  const old = liveOf(subscriptions).filter(
    (search) => search.createdAt < changedAt && isReplaceable(found, search),
  );

  if (owedSince === null && (old.length === 0 || (await isReplanned(found)))) {
    return;
  }

  if (!(await takeReplanPlace(message))) {
    await tryAgainIn(waitForPlaceMs, message);
    return;
  }

  const product = await rewriteIfOwed(found, owedSince);

  if (old.length > 0) {
    await replaceSearches(product, subscriptions, old, startedAt);
  }

  await markReplanned(product);
}

export async function replanSearchesJob(message: ReplanMessage): Promise<void> {
  const { productId } = message;
  const claimKey = `engine:replan-run:${productId}`;
  await endReplanSession(productId);

  if (!(await claimOnce(claimKey, RUN_TTL_MS))) {
    await tryAgainIn(time.ONE_MINUTE, message);
    return;
  }

  try {
    await replan(message);
  } catch (err) {
    if (!isMissingKey(err)) {
      throw err;
    }

    await reportMissingKey("OPENROUTER_API_KEY");
  } finally {
    await releaseClaim(claimKey);
  }
}
