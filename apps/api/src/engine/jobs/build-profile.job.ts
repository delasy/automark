import { isOnboarding, type Product, repositories, type UnpaidRunKind } from "@huglead/db";
import { enqueue } from "../enqueue.js";
import type { EngineMessageOf } from "../messages.js";
import { hasTimeToSearch, previewConstants } from "../preview/constants.js";
import { enqueueWaitingLeads } from "../preview/resume-paid-work.js";
import { BudgetRefusedError, currentUnpaidRun } from "../preview/unpaid-run.js";
import { missingEvents } from "../profile/buying-events.js";
import { profileConstants } from "../profile/constants.js";
import { planSearches } from "../profile/plan-searches.js";
import {
  competitorKey,
  isBuyerSearch,
  liveOf,
  type SearchMix,
  watchedCompetitor,
} from "../profile/searches.js";
import {
  createTemplates,
  findBuilding,
  isStillCurrent,
  storeProfile,
} from "../profile/store-profile.js";
import { gradeStoredSignals } from "../signals.js";
import { signalSources, type SignalSources } from "../sources/registry.js";
import { subscribeProduct } from "../subscriptions.js";

type BuildMessage = EngineMessageOf<"profile.build">;

function mayStartSearches({ previewEndsAt }: Product): boolean {
  return currentUnpaidRun() === undefined || hasTimeToSearch(previewEndsAt, new Date());
}

async function startSearches(
  product: Product,
  sources: SignalSources,
  mix: SearchMix,
): Promise<void> {
  const { competitors, id: productId } = product;
  const named = new Set(competitors.map(competitorKey));
  const all = await repositories.productQuery.listByProductId(productId);
  const subscriptions = all.filter((search) => {
    const watched = watchedCompetitor(search);
    return watched === null || (search.droppedAt === null && named.has(watched));
  });
  const replaced = liveOf(all).filter((search) => !subscriptions.includes(search));
  const live = liveOf(subscriptions);

  await Promise.all(
    live.map(({ queryId }) => gradeStoredSignals({ now: new Date(), productId, queryId })),
  );

  const planned = await planSearches(product, subscriptions, mix);

  if (!mayStartSearches(product) || !(await isStillCurrent(product))) {
    return;
  }

  if (live.length === 0 && planned.length === 0) {
    throw new Error("The search plan has no usable search");
  }

  for (const { queryId } of replaced) {
    await repositories.productQuery.drop({ now: new Date(), productId, queryId });
  }

  for (const search of planned) {
    await subscribeProduct({ ...search, product }, new Date(), sources);
  }
}

async function queueSecondRound({ id: productId, updatedAt }: Product): Promise<void> {
  const live = liveOf(await repositories.productQuery.listByProductId(productId));
  const queryIds = live
    .filter(({ createdAt, query }) => createdAt >= updatedAt && isBuyerSearch(query))
    .map(({ queryId }) => queryId);

  if (queryIds.length > 0) {
    await enqueue(
      { type: "searches.extend", productId, round: 2, queryIds },
      { delaySeconds: profileConstants.roundPauseSeconds },
    );
  }
}

async function finishPaidBuild(product: Product, sources: SignalSources): Promise<void> {
  await startSearches(product, sources, profileConstants.searchMix);

  if (!(await isStillCurrent(product))) {
    return;
  }

  await queueSecondRound(product);

  if (isOnboarding(product)) {
    await enqueueWaitingLeads(product.id);
  }

  await repositories.product.updateIfUnchanged(product, {
    status: "ready",
    onboardingStep: null,
    previewEndsAt: null,
  });

  const choseBeforePaying = isOnboarding(product) && product.trackedEvents !== null;

  if (choseBeforePaying || missingEvents(product, []).length > 0) {
    await enqueue({ type: "events.plan", productId: product.id });
  }
}

async function finishUnpaidBuild(
  product: Product,
  kind: UnpaidRunKind,
  sources: SignalSources,
): Promise<void> {
  if (kind === "preview" && mayStartSearches(product)) {
    await startSearches(product, sources, previewConstants.searchMix);
  }

  await repositories.product.updateIfUnchanged(product, { status: "ready" });
}

async function stopRefusedBuild({ productId, startedAt }: BuildMessage): Promise<void> {
  const product = await findBuilding(productId, startedAt);

  if (product !== null) {
    await repositories.product.updateIfUnchanged(product, {
      status: product.offer === "" ? "needs_description" : "ready",
    });
  }
}

async function build(
  found: Product,
  startedAt: string | undefined,
  sources: SignalSources,
): Promise<void> {
  const product = found.offer === "" ? await storeProfile(found, startedAt) : found;

  if (product === null) {
    return;
  }

  await createTemplates(product);
  const unpaidRun = currentUnpaidRun();

  if (unpaidRun === undefined) {
    await finishPaidBuild(product, sources);
  } else {
    await finishUnpaidBuild(product, unpaidRun.kind, sources);
  }
}

export async function buildProfileJob(
  message: BuildMessage,
  sources: SignalSources = signalSources,
): Promise<void> {
  const { productId, startedAt } = message;
  const found = await findBuilding(productId, startedAt);

  if (found === null) {
    return;
  }

  try {
    await build(found, startedAt, sources);
  } catch (err) {
    if (err instanceof BudgetRefusedError) {
      await stopRefusedBuild(message);
    }

    throw err;
  }
}
