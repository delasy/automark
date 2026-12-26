import { isOnboarding, type Product, repositories } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { engineConstants } from "../constants.js";
import { enqueue, enqueueTogether } from "../enqueue.js";
import { isSameSearch } from "../fingerprint.js";
import type { EngineMessageOf } from "../messages.js";
import { competitorKey, competitorSearches } from "../profile/searches.js";
import { reportFailure } from "../report-failure.js";
import {
  customerOwedSince,
  endReplanSession,
  oweCustomer,
  settleCustomer,
  startReplanSession,
} from "./replan-claims.js";
import { hasTargets, haveSameTargets } from "./targets.js";

type Competitors = Product["competitors"];
type ReplanMessage = EngineMessageOf<"searches.replan">;
type TargetingMessage = EngineMessageOf<"targeting.apply">;

const REPLAN_DELAY_SECONDS = engineConstants.searchReplans.sessionMs / time.ONE_SECOND;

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

function hasSameCustomer(before: Product, after: Product): boolean {
  return before.offer === after.offer && before.icp === after.icp;
}

export function isPlanOutdated(planned: Product, current: Product): boolean {
  return !(
    haveSameTargets(planned, current) &&
    hasSameCustomer(planned, current) &&
    planned.description === current.description &&
    planned.painPoints.join("\n") === current.painPoints.join("\n")
  );
}

function replanOf(before: Product, after: Product): ReplanMessage | null {
  const { id: productId, status, updatedAt } = after;

  return status === "ready" && isPlanOutdated(before, after)
    ? { type: "searches.replan", productId, changedAt: updatedAt.toISOString() }
    : null;
}

async function claimReplan(
  message: ReplanMessage,
  before: Product,
  after: Product,
): Promise<boolean> {
  const { changedAt, productId } = message;

  if (!hasSameCustomer(before, after)) {
    await settleCustomer(productId);
  } else if (after.description !== null && after.description !== before.description) {
    await oweCustomer(productId, changedAt);
  }

  return startReplanSession(message);
}

async function giveUpReplan(
  { changedAt, productId }: ReplanMessage,
  owedBefore: string | null,
): Promise<void> {
  await reportFailure(
    "engine_replan_release",
    async () => {
      await endReplanSession(productId, changedAt);
      await settleCustomer(productId, changedAt);

      if (owedBefore !== null) {
        await oweCustomer(productId, owedBefore);
      }
    },
    { productId },
  );
}

async function takeBack(before: Product, after: Product): Promise<void> {
  const {
    competitors,
    description,
    exclusions,
    icp,
    keywords,
    offer,
    painPoints,
    status,
    targetCompanySizes,
    targetCompanyTypes,
    targetIndustries,
    targetLocations,
    targetTitles,
  } = before;

  await repositories.product.updateIfUnchanged(after, {
    competitors,
    description,
    exclusions,
    icp,
    keywords,
    offer,
    painPoints,
    status,
    targetCompanySizes,
    targetCompanyTypes,
    targetIndustries,
    targetLocations,
    targetTitles,
  });
}

async function sendChange(before: Product, after: Product): Promise<void> {
  const change = changeOf(before, after);
  const replan = replanOf(before, after);
  const changes = change === null ? [] : [{ body: change }];

  if (replan === null) {
    await enqueueTogether(changes);
    return;
  }

  const owedBefore = await customerOwedSince(replan.productId);

  try {
    const startsSession = await claimReplan(replan, before, after);
    const replans = startsSession ? [{ body: replan, delaySeconds: REPLAN_DELAY_SECONDS }] : [];
    await enqueueTogether([...changes, ...replans]);
  } catch (err) {
    await giveUpReplan(replan, owedBefore);
    throw err;
  }
}

export async function startWaitingKeywords({ id: productId, keywords }: Product): Promise<void> {
  if (keywords.length === 0) {
    return;
  }

  await reportFailure(
    "engine_waiting_keywords",
    async () =>
      enqueue({
        type: "targeting.apply",
        productId,
        changedAt: new Date().toISOString(),
        addedCompetitors: [],
        addedKeywords: [],
        haveTargetsChanged: false,
        removedCompetitors: [],
        removedKeywords: [],
      }),
    { productId },
  );
}

export async function sendTargetingChange(before: Product, after: Product): Promise<void> {
  if (isOnboarding(before)) {
    return;
  }

  try {
    await sendChange(before, after);
  } catch (err) {
    await takeBack(before, after);
    throw err;
  }
}
