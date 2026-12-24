import {
  type BuyerSearch,
  type Product,
  type ProductQueryWithQuery,
  repositories,
} from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { claimOnce, releaseClaim } from "../../lib/claims.js";
import { reportError } from "../../lib/error-reporting.js";
import { enqueue } from "../enqueue.js";
import type { QueryDescription } from "../fingerprint.js";
import { leadsFound } from "../leads-found.js";
import type { EngineMessageOf } from "../messages.js";
import { isMissingKey, reportMissingKey } from "../missing-key.js";
import { profileConstants } from "../profile/constants.js";
import { planSearches } from "../profile/plan-searches.js";
import { isBuyerSearch, liveOf, markDropped } from "../profile/searches.js";
import { reportFailure } from "../report-failure.js";
import { isSpendAlarmOn } from "../spend-alarm.js";
import { subscribeProduct } from "../subscriptions.js";

const { leadGoal, roundPauseSeconds, searchRounds } = profileConstants;

async function findProductShortOfLeads(productId: string): Promise<Product | null> {
  const product = await repositories.product.findById(productId);

  if (product?.status !== "ready") {
    return null;
  }

  const counts = await repositories.lead.countByStatus(product.teamId, productId);
  return leadsFound(counts) >= leadGoal || (await isSpendAlarmOn(new Date())) ? null : product;
}

async function planOrReportMissingKey(
  product: Product,
  subscriptions: readonly ProductQueryWithQuery[],
): Promise<QueryDescription[]> {
  try {
    return await planSearches(product, subscriptions);
  } catch (err) {
    if (!isMissingKey(err)) {
      throw err;
    }

    await reportMissingKey("OPENROUTER_API_KEY");
    return [];
  }
}

async function swapOneForOne(
  product: Product,
  dead: readonly BuyerSearch[],
  planned: readonly QueryDescription[],
  replacements: Map<string, string>,
): Promise<void> {
  const mostGradedFirst = dead.toSorted((left, right) => right.gradedCount - left.gradedCount);

  for (const search of planned.filter(isBuyerSearch)) {
    const next = mostGradedFirst.find(
      ({ queryId, source }) => source === search.source && !replacements.has(queryId),
    );

    if (next !== undefined) {
      const { queryId } = next;
      const { query, subscribed } = await subscribeProduct({ ...search, product });

      if (subscribed) {
        replacements.set(queryId, query.id);
        await repositories.productQuery.drop({
          leadCount: 0,
          now: new Date(),
          productId: product.id,
          queryId,
        });
      }
    }
  }
}

async function runRound(
  product: Product,
  queryIds: readonly string[],
  replacements: Map<string, string>,
): Promise<string[]> {
  const { id: productId, teamId } = product;
  const subscriptions = await repositories.productQuery.listByProductId(productId);
  const own = liveOf(subscriptions)
    .map(({ queryId }) => queryId)
    .filter((queryId) => queryIds.includes(queryId));
  const searches = await repositories.productQuery.listBuyerSearches({ productId, teamId });
  const ownFinished = searches.filter(
    ({ progress, queryId }) => progress === "finished" && own.includes(queryId),
  );
  const dead = ownFinished.filter(({ leadCount }) => leadCount === 0);

  if (dead.length === 0) {
    return ownFinished.length < own.length ? own : [];
  }

  const kept = own.filter((id) => !dead.some(({ queryId }) => queryId === id));
  const leavingRoom = subscriptions
    .filter(({ query, queryId }) => isBuyerSearch(query) && !kept.includes(queryId))
    .map(({ queryId }) => queryId);
  const planned = await planOrReportMissingKey(
    product,
    markDropped(subscriptions, new Set(leavingRoom), new Date()),
  );

  if ((await findProductShortOfLeads(productId)) === null) {
    return [];
  }

  await swapOneForOne(product, dead, planned, replacements);
  return replacements.size === 0 ? [] : own.map((id) => replacements.get(id) ?? id);
}

async function startNextRound(productId: string, round: number, queryIds: string[]): Promise<void> {
  await enqueue(
    { type: "searches.extend", productId, round: round + 1, queryIds },
    { delaySeconds: roundPauseSeconds },
  );
}

export async function extendSearchesJob({
  productId,
  queryIds,
  round,
}: EngineMessageOf<"searches.extend">): Promise<void> {
  const product = await findProductShortOfLeads(productId);
  const claimKey = `engine:extend:${productId}:${String(round)}`;

  if (product === null || !(await claimOnce(claimKey, time.ONE_DAY))) {
    return;
  }

  const replacements = new Map<string, string>();

  try {
    const nextIds = await runRound(product, queryIds, replacements);

    if (nextIds.length > 0 && round < searchRounds) {
      await startNextRound(productId, round, nextIds);
    }
  } catch (err) {
    await reportFailure("engine_extend_release", () => releaseClaim(claimKey), { productId });

    if (replacements.size === 0 || round >= searchRounds) {
      throw err;
    }

    reportError(err, { extra: { productId, round } });
    await startNextRound(productId, round, [...queryIds, ...replacements.values()]);
  }
}
