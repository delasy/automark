import { type LeadWithContext, type Product, repositories } from "@huglead/db";
import { engineConstants } from "../constants.js";
import { createLeads } from "../grading/create-leads.js";
import { decidedLeadsOf, learnFrom, type RejectionLessons } from "../grading/rejection-lessons.js";
import { fitLossesOf, LIKE_REJECTED, weighAgain, weighLead } from "../grading/weigh-grades.js";
import type { EngineMessageOf } from "../messages.js";
import { profileConstants } from "../profile/constants.js";
import { liveOf, roomIn, searchMixOf } from "../profile/searches.js";
import { wasDroppedForRejections } from "../rejected-searches.js";
import { subscribeProduct } from "../subscriptions.js";

const {
  rejectedSearches: { minRejected },
  rejectionLessons: { regradesPerUndo },
} = engineConstants;
const { trackingLimits } = profileConstants;

async function raiseScores(
  { id: productId }: Product,
  learned: RejectionLessons,
  now: Date,
): Promise<void> {
  const lowered = await repositories.signalGrade.listByFilterReason({
    filterReason: LIKE_REJECTED,
    limit: regradesPerUndo,
    productId,
  });
  const unlinked = lowered.filter(({ leadId }) => leadId === null);
  const signals = unlinked.map(({ signal }) => signal);
  const fitLosses = await fitLossesOf(signals, learned);

  for (const grade of unlinked) {
    await weighAgain(grade, fitLosses.get(grade.signalId) ?? 0);
  }

  const leadIds = new Set(lowered.flatMap(({ leadId }) => leadId ?? []));
  const leads = await Promise.all([...leadIds].map((id) => repositories.lead.findById(id)));

  for (const lead of leads.filter((found) => found !== null)) {
    await weighLead(lead, learned);
  }

  await createLeads({ now, productId, signalIds: signals.map(({ id }) => id) });
}

async function bringBackSearch(
  product: Product,
  { topSignalId }: LeadWithContext,
  now: Date,
): Promise<void> {
  const { id: productId } = product;
  const queryId =
    topSignalId === null
      ? null
      : await repositories.signalGrade.findQueryId(productId, topSignalId);
  const subscriptions = await repositories.productQuery.listByProductId(productId);
  const dropped = subscriptions.find((subscription) => subscription.queryId === queryId);

  if (dropped === undefined || dropped.droppedAt === null) {
    return;
  }

  const { droppedAt, origin, query } = dropped;
  const isStillRejected = await repositories.productQuery.hasOnlyRejected({
    minRejected,
    productId,
    queryId: query.id,
  });

  if (
    isStillRejected ||
    !(await wasDroppedForRejections({ droppedAt, productId, queryId: query.id }))
  ) {
    return;
  }

  const replacements = liveOf(subscriptions).filter(
    ({ createdAt, query: { source }, subscribedAt }) =>
      source === query.source &&
      [createdAt, subscribedAt].some((addedAt) => addedAt.getTime() === droppedAt.getTime()),
  );
  const idle = replacements.find(({ leadCount }) => leadCount === 0);
  const mix = searchMixOf(product, subscriptions);
  const limits = replacements.length === 0 ? { ...mix, ...trackingLimits } : mix;

  if (idle === undefined && roomIn(query.source, subscriptions, limits[query.source]) === 0) {
    return;
  }

  await subscribeProduct({ ...query, origin, product }, now);

  if (idle !== undefined) {
    await repositories.productQuery.drop({ leadCount: 0, now, productId, queryId: idle.queryId });
  }
}

export async function rejectionChangedJob({
  leadId,
}: EngineMessageOf<"rejection.changed">): Promise<void> {
  const now = new Date();
  const lead = await repositories.lead.findById(leadId);
  const product = lead === null ? null : await repositories.product.findById(lead.productId);

  if (lead === null || product === null) {
    return;
  }

  await raiseScores(product, await learnFrom(product, await decidedLeadsOf(product.id)), now);
  await bringBackSearch(product, lead, now);
}
