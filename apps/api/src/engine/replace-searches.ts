import {
  type DeadSearchLimits,
  type Product,
  type ProductQueryWithQuery,
  repositories,
} from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { reportError, reportMessage } from "../lib/error-reporting.js";
import { engineConstants } from "./constants.js";
import type { QueryDescription } from "./fingerprint.js";
import { isMissingKey, reportMissingKey } from "./missing-key.js";
import { planSearches } from "./profile/plan-searches.js";
import { liveOf } from "./profile/searches.js";
import { reportFailure } from "./report-failure.js";
import { signalSources, type SignalSources } from "./sources/registry.js";
import { subscribeProduct } from "./subscriptions.js";

type SearchPlanner = typeof planSearches;

interface ReplaceContext {
  now: Date;
  plan: SearchPlanner;
  sources: SignalSources;
}

const { dropQueryAfterMs, gradeOverdueAfterMs, productReplansPerTick, sourceSilentAfterMs } =
  engineConstants;

function before(now: Date, ms: number): Date {
  return new Date(now.getTime() - ms);
}

function deadSearchLimits(now: Date): DeadSearchLimits {
  return {
    gradeOverdueBefore: before(now, gradeOverdueAfterMs),
    noLeadSince: before(now, dropQueryAfterMs),
    sourceRanSince: before(now, sourceSilentAfterMs),
  };
}

export async function restartClocks(now: Date = new Date()): Promise<void> {
  await repositories.productQuery.restartClocks(now, deadSearchLimits(now));
}

async function planOrReport(
  product: Product,
  subscriptions: readonly ProductQueryWithQuery[],
  plan: SearchPlanner,
): Promise<QueryDescription[] | null> {
  try {
    return await plan(product, subscriptions);
  } catch (err) {
    if (isMissingKey(err)) {
      await reportMissingKey("OPENROUTER_API_KEY");
    } else {
      reportError(err, { extra: { phase: "engine_replace_plan", productId: product.id } });
    }

    return null;
  }
}

async function subscribeToAll(
  product: Product,
  searches: readonly QueryDescription[],
  { now, sources }: ReplaceContext,
): Promise<number> {
  let subscribed = 0;

  for (const search of searches) {
    await reportFailure(
      "engine_replace_subscribe",
      async () => {
        await subscribeProduct({ ...search, product }, now, sources);
        subscribed += 1;
      },
      { productId: product.id },
    );
  }

  return subscribed;
}

async function hasOtherSearch(productId: string, claimed: ReadonlySet<string>): Promise<boolean> {
  const live = liveOf(await repositories.productQuery.listByProductId(productId));
  return live.some(({ queryId }) => !claimed.has(queryId));
}

async function replaceSearchesOf(productId: string, context: ReplaceContext): Promise<void> {
  const { now, plan } = context;
  const claimedAt = before(now, dropQueryAfterMs - time.ONE_DAY);
  const claimed = new Set(
    await repositories.productQuery.claimDead({
      claimedAt,
      limits: deadSearchLimits(now),
      now,
      productId,
    }),
  );
  const product = claimed.size === 0 ? null : await repositories.product.findById(productId);

  if (product === null) {
    return;
  }

  const subscriptions = await repositories.productQuery.listByProductId(productId);
  const planned = await planOrReport(
    product,
    subscriptions.map((subscription) =>
      claimed.has(subscription.queryId) ? { ...subscription, droppedAt: now } : subscription,
    ),
    plan,
  );

  if (planned === null) {
    return;
  }

  if (planned.length === 0 && !(await hasOtherSearch(productId, claimed))) {
    reportMessage("Dead searches kept: they are the last and the plan is empty", "warning", {
      extra: { productId, searches: claimed.size },
    });
    return;
  }

  if (planned.length > 0 && (await subscribeToAll(product, planned, context)) === 0) {
    return;
  }

  await repositories.productQuery.dropClaimed({
    claimedAt,
    now,
    productId,
    queryIds: [...claimed],
  });
}

export async function replaceDeadSearches(
  now: Date = new Date(),
  sources: SignalSources = signalSources,
  plan: SearchPlanner = planSearches,
): Promise<void> {
  const productIds = await repositories.productQuery.listProductIdsWithDead({
    limit: productReplansPerTick,
    limits: deadSearchLimits(now),
  });

  await Promise.all(
    productIds.map((productId) =>
      reportFailure("engine_replace", () => replaceSearchesOf(productId, { now, plan, sources }), {
        productId,
      }),
    ),
  );
}
