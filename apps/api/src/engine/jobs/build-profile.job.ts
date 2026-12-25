import { MessageChannel, type Product, repositories } from "@huglead/db";
import { enqueue } from "../enqueue.js";
import type { EngineMessageOf } from "../messages.js";
import { missingEvents } from "../profile/buying-events.js";
import { lookUpCompetitors } from "../profile/competitors.js";
import { profileConstants } from "../profile/constants.js";
import { type TemplateDraft, templateOrDefault } from "../profile/message-templates.js";
import { planSearches } from "../profile/plan-searches.js";
import { readSite } from "../profile/read-site.js";
import { isBuyerSearch, liveOf, watchedCompetitor } from "../profile/searches.js";
import { isNamedAfterHost } from "../profile/website.js";
import { writeProfile } from "../profile/write-profile.js";
import { gradeStoredSignals } from "../signals.js";
import { signalSources, type SignalSources } from "../sources/registry.js";
import { subscribeProduct } from "../subscriptions.js";

async function isStillCurrent({ id, updatedAt }: Product): Promise<boolean> {
  const stored = await repositories.product.findById(id);
  return stored?.updatedAt.getTime() === updatedAt.getTime();
}

async function createTemplates(
  { id: productId, organizationId }: Product,
  drafts?: Record<MessageChannel, TemplateDraft>,
): Promise<void> {
  await repositories.messageTemplate.createMissing(
    Object.values(MessageChannel).map((channel) => ({
      ...templateOrDefault(channel, drafts?.[channel]),
      channel,
      productId,
      organizationId,
    })),
  );
}

async function storeProfile(product: Product): Promise<Product | null> {
  const { description } = product;
  const pageText = await readSite(product);
  const profile =
    pageText === null && description === null ? null : await writeProfile(product, pageText);
  const competitors = profile === null ? [] : await lookUpCompetitors(profile.competitors, product);

  if (profile === null) {
    await repositories.product.updateIfUnchanged(product, { status: "needs_description" });
    return null;
  }

  if (!(await isStillCurrent(product))) {
    return null;
  }

  const { icp, name, offer, painPoints, templates, voice } = profile;
  await createTemplates(product, templates);

  return repositories.product.updateIfUnchanged(product, {
    offer,
    icp: product.icp || icp,
    voice: product.voice || voice,
    painPoints: product.painPoints.length > 0 ? product.painPoints : painPoints,
    ...(isNamedAfterHost(product) ? { name } : {}),
    competitors,
  });
}

async function startSearches(product: Product, sources: SignalSources): Promise<void> {
  const { competitors, id: productId } = product;
  const named = new Set(competitors.map(({ domain }) => domain));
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

  const planned = await planSearches(product, subscriptions);

  if (!(await isStillCurrent(product))) {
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

export async function buildProfileJob(
  { productId }: EngineMessageOf<"profile.build">,
  sources: SignalSources = signalSources,
): Promise<void> {
  const found = await repositories.product.findById(productId);

  if (found?.status !== "building") {
    return;
  }

  const product = found.offer === "" ? await storeProfile(found) : found;

  if (product === null) {
    return;
  }

  await createTemplates(product);
  await startSearches(product, sources);

  if (await isStillCurrent(product)) {
    await queueSecondRound(product);
    await repositories.product.updateIfUnchanged(product, { status: "ready" });

    if (missingEvents(product, []).length > 0) {
      await enqueue({ type: "events.plan", productId });
    }
  }
}
