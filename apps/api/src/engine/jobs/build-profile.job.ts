import {
  isOnboarding,
  type Product,
  type ProductQueryWithQuery,
  repositories,
  type UnpaidRunKind,
} from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { claimOnce, releaseClaim } from "../../lib/claims.js";
import { isBalanceRefusal } from "../balance-refusal.js";
import { enqueue } from "../enqueue.js";
import type { EngineMessageOf } from "../messages.js";
import { hasTimeToSearch, previewConstants } from "../preview/constants.js";
import { enqueueWaitingLeads, resumePaidWork } from "../preview/resume-paid-work.js";
import { recordSetupFailure } from "../preview/setup-failure.js";
import { BudgetRefusedError, currentUnpaidRun } from "../preview/unpaid-run.js";
import { missingEvents } from "../profile/buying-events.js";
import { completeCompetitors } from "../profile/complete-competitors.js";
import { profileConstants } from "../profile/constants.js";
import { startKeywordSearches } from "../profile/keyword-searches.js";
import { createTemplates } from "../profile/message-templates.js";
import { ownSearches } from "../profile/own-searches.js";
import { planSearches } from "../profile/plan-searches.js";
import {
  competitorKey,
  isBuyerSearch,
  isChosenKeyword,
  liveOf,
  type SearchMix,
  searchMixOf,
  watchedCompetitor,
} from "../profile/searches.js";
import { findBuilding, isStillCurrent, storeProfile } from "../profile/store-profile.js";
import { reportFailure } from "../report-failure.js";
import { gradeStoredSignals } from "../signals.js";
import { signalSources, type SignalSources } from "../sources/registry.js";
import { subscribeProduct } from "../subscriptions.js";
import { releaseHiddenLeads } from "../targeting/hidden-leads.js";
import { sendMissedChanges } from "../targeting/missed-changes.js";
import { VendorError } from "../vendor-error.js";

type BuildMessage = EngineMessageOf<"profile.build">;

function mayStartSearches({ previewEndsAt }: Product): boolean {
  return currentUnpaidRun() === undefined || hasTimeToSearch(previewEndsAt, new Date());
}

function currentSearchesOf(
  { competitors }: Product,
  subscriptions: readonly ProductQueryWithQuery[],
): ProductQueryWithQuery[] {
  const named = new Set(competitors.map(competitorKey));

  return subscriptions.filter((search) => {
    const watched = watchedCompetitor(search);
    return watched === null || (search.droppedAt === null && named.has(watched));
  });
}

function mixOf(
  product: Product,
  subscriptions: readonly ProductQueryWithQuery[],
  isPreview: boolean,
): SearchMix {
  if (isPreview) {
    return previewConstants.searchMix;
  }

  const mix = searchMixOf(product, subscriptions);
  const named = isOnboarding(product)
    ? Math.min(product.competitors.length, profileConstants.trackingLimits.competitor)
    : 0;

  return {
    ...mix,
    competitor: Math.max(mix.competitor, named),
    followers: Math.max(mix.followers, named),
  };
}

async function startSearches(
  product: Product,
  sources: SignalSources,
  isPreview: boolean,
): Promise<void> {
  const { id: productId } = product;
  const before = await repositories.productQuery.listByProductId(productId);

  await Promise.all(
    liveOf(currentSearchesOf(product, before)).map(({ queryId }) =>
      gradeStoredSignals({ now: new Date(), productId, queryId }),
    ),
  );

  if (!mayStartSearches(product) || !(await isStillCurrent(product))) {
    return;
  }

  const all = await startKeywordSearches(product, before, { isPreview, sources });
  const subscriptions = currentSearchesOf(product, all);
  const replaced = liveOf(all).filter((search) => !subscriptions.includes(search));
  const mix = mixOf(product, subscriptions, isPreview);
  const planned = await planSearches(product, subscriptions, mix);

  if (!mayStartSearches(product) || !(await isStillCurrent(product))) {
    return;
  }

  if (liveOf(subscriptions).length === 0 && planned.length === 0) {
    throw new Error("The search plan has no usable search");
  }

  for (const { queryId } of replaced) {
    await repositories.productQuery.drop({ now: new Date(), productId, queryId });
  }

  for (const search of planned) {
    await subscribeProduct({ ...search, product }, new Date(), sources);
  }
}

async function queueSecondRound(product: Product): Promise<void> {
  const { id: productId, updatedAt } = product;
  const live = liveOf(await repositories.productQuery.listByProductId(productId));
  const queryIds = live
    .filter(
      ({ createdAt, query }) =>
        createdAt >= updatedAt && isBuyerSearch(query) && !isChosenKeyword(product, query),
    )
    .map(({ queryId }) => queryId);

  if (queryIds.length > 0) {
    await enqueue(
      { type: "searches.extend", productId, round: 2, queryIds },
      { delaySeconds: profileConstants.roundPauseSeconds },
    );
  }
}

async function sendPreviewLeads(productId: string): Promise<void> {
  const claimKey = `engine:preview-leads:${productId}`;

  if (!(await claimOnce(claimKey, time.ONE_YEAR))) {
    return;
  }

  try {
    await releaseHiddenLeads(productId);
    await enqueueWaitingLeads(productId);
  } catch (err) {
    await releaseClaim(claimKey);
    throw err;
  }
}

async function finishPaidBuild(
  described: Product,
  hadCompetitors: boolean,
  sources: SignalSources,
): Promise<void> {
  if (isOnboarding(described)) {
    await sendPreviewLeads(described.id);
  }

  const isIncomplete = hadCompetitors && isOnboarding(described);
  const product = isIncomplete ? await completeCompetitors(described) : described;

  if (product === null) {
    return;
  }

  await startSearches(product, sources, false);

  if (!(await isStillCurrent(product))) {
    return;
  }

  await queueSecondRound(product);

  if (isOnboarding(product)) {
    await sendMissedChanges(product, product.updatedAt);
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

  if (ownSearches(product).length > 0) {
    await enqueue({ type: "accounts.sync", productId: product.id });
  }
}

async function finishUnpaidBuild(
  product: Product,
  kind: UnpaidRunKind,
  sources: SignalSources,
): Promise<void> {
  if (kind === "preview" && mayStartSearches(product)) {
    await startSearches(product, sources, true);
  }

  await repositories.product.updateIfUnchanged(product, { status: "ready" });
}

async function resumeIfPaid(productId: string): Promise<boolean> {
  const access = await repositories.engineAccess.ofProduct(productId);

  if (access?.isPaying !== true) {
    return false;
  }

  await resumePaidWork(access.organizationId);
  return true;
}

function endsBuild(err: unknown): boolean {
  const isPreview = currentUnpaidRun()?.kind === "preview";

  return (
    err instanceof BudgetRefusedError || (isPreview && err instanceof VendorError && !err.retryable)
  );
}

async function stopBuild({ productId, startedAt }: BuildMessage): Promise<void> {
  const product = await findBuilding(productId, startedAt);

  if (product !== null) {
    await repositories.product.updateIfUnchanged(product, {
      status: product.offer === "" && product.description === null ? "needs_description" : "ready",
    });
  }
}

async function recordFailedSetup({ productId, startedAt }: BuildMessage, err: unknown) {
  const isForBalance = isBalanceRefusal(err);

  if (!isForBalance && (!(err instanceof VendorError) || err.retryable)) {
    return;
  }

  const product = await findBuilding(productId, startedAt);

  if (product !== null) {
    await recordSetupFailure(product, isForBalance ? "free" : "counted");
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
    await finishPaidBuild(product, found.competitors.length > 0, sources);
  } else {
    await finishUnpaidBuild(product, unpaidRun.kind, sources);
    await resumeIfPaid(product.id);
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
    if (currentUnpaidRun() === undefined) {
      await reportFailure("engine_setup_failure", async () => recordFailedSetup(message, err));
    }

    if (endsBuild(err)) {
      await stopBuild(message);

      if (await resumeIfPaid(productId)) {
        return;
      }
    }

    throw err;
  }
}
