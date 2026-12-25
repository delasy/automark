import {
  type LeadWithContext,
  type Product,
  type ProductQueryWithQuery,
  repositories,
} from "@huglead/db";
import { engineConstants } from "../constants.js";
import { createLeads } from "../grading/create-leads.js";
import { decidedLeadsOf, learnFrom, type RejectionLessons } from "../grading/rejection-lessons.js";
import { fitLossesOf, LIKE_REJECTED, weighAgain, weighLead } from "../grading/weigh-grades.js";
import type { EngineMessageOf } from "../messages.js";
import { liveOf, roomIn } from "../profile/searches.js";
import { subscribeProduct } from "../subscriptions.js";

const {
  rejectedSearches: { minRejected },
  rejectionLessons: { regradesPerUndo },
} = engineConstants;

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

async function makeRoomFor(
  { productId, query: { source } }: ProductQueryWithQuery,
  replacements: readonly ProductQueryWithQuery[],
  subscriptions: readonly ProductQueryWithQuery[],
  now: Date,
): Promise<boolean> {
  const idle = liveOf(replacements).find(
    ({ leadCount, query }) => leadCount === 0 && query.source === source,
  );

  return idle === undefined
    ? roomIn(source, subscriptions) > 0
    : repositories.productQuery.drop({ leadCount: 0, now, productId, queryId: idle.queryId });
}

async function bringBackSearch(
  product: Product,
  { topSignalId }: LeadWithContext,
  rejectedAt: Date,
  now: Date,
): Promise<void> {
  const { id: productId } = product;
  const queryId =
    topSignalId === null
      ? null
      : await repositories.signalGrade.findQueryId(productId, topSignalId);
  const subscriptions = await repositories.productQuery.listByProductId(productId);
  const dropped = subscriptions.find((subscription) => subscription.queryId === queryId);
  const droppedAt = dropped?.droppedAt?.getTime();

  if (dropped === undefined || droppedAt === undefined || droppedAt < rejectedAt.getTime()) {
    return;
  }

  const { origin, query } = dropped;
  const replacements = subscriptions.filter(
    ({ subscribedAt }) => subscribedAt.getTime() === droppedAt,
  );

  if (
    replacements.length === 0 ||
    (await repositories.productQuery.hasOnlyRejected({
      minRejected,
      productId,
      queryId: query.id,
    }))
  ) {
    return;
  }

  if (await makeRoomFor(dropped, replacements, subscriptions, now)) {
    await subscribeProduct({ ...query, origin, product }, now);
  }
}

export async function undoRejectionJob({
  leadId,
  rejectedAt,
}: EngineMessageOf<"rejection.undone">): Promise<void> {
  const now = new Date();
  const lead = await repositories.lead.findById(leadId);
  const product = lead === null ? null : await repositories.product.findById(lead.productId);

  if (lead === null || product === null) {
    return;
  }

  await raiseScores(product, await learnFrom(product, await decidedLeadsOf(product.id)), now);
  await bringBackSearch(product, lead, new Date(rejectedAt), now);
}
