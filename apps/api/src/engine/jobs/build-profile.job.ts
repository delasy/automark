import { MessageChannel, type Product, repositories } from "@huglead/db";
import { enqueue } from "../enqueue.js";
import type { EngineMessageOf } from "../messages.js";
import { lookUpCompetitors } from "../profile/competitors.js";
import { profileConstants } from "../profile/constants.js";
import { templateOrDefault } from "../profile/message-templates.js";
import { planSearches } from "../profile/plan-searches.js";
import { readSite } from "../profile/read-site.js";
import { isBuyerSearch, liveOf, watchedCompetitor } from "../profile/searches.js";
import { writeProfile } from "../profile/write-profile.js";
import { gradeStoredSignals } from "../signals.js";
import { signalSources, type SignalSources } from "../sources/registry.js";
import { subscribeProduct } from "../subscriptions.js";

async function isStillCurrent({ id, updatedAt }: Product): Promise<boolean> {
  const stored = await repositories.product.findById(id);
  return stored?.updatedAt.getTime() === updatedAt.getTime();
}

async function storeProfile(product: Product): Promise<Product | null> {
  const { description, id: productId, teamId } = product;
  const pageText = await readSite(product);
  const profile =
    pageText === null && description === null ? null : await writeProfile(product, pageText);
  const competitors = profile === null ? [] : await lookUpCompetitors(profile.competitors, product);

  if (!(await isStillCurrent(product))) {
    return null;
  }

  if (profile === null) {
    await repositories.product.update(productId, { status: "needs_description" });
    return null;
  }

  const { templates, ...fields } = profile;

  await repositories.messageTemplate.createMissing(
    Object.values(MessageChannel).map((channel) => ({
      ...templateOrDefault(channel, templates[channel]),
      channel,
      productId,
      teamId,
    })),
  );

  return repositories.product.update(productId, { ...fields, competitors, exclusions: [] });
}

async function startSearches(product: Product, sources: SignalSources): Promise<void> {
  const { competitors, id: productId } = product;
  const all = await repositories.productQuery.listByProductId(productId);
  const replaced = liveOf(all).filter((search) => {
    const watched = watchedCompetitor(search);
    return watched !== null && !competitors.some(({ domain }) => domain === watched);
  });
  const subscriptions = all.filter((search) => !replaced.includes(search));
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

  await startSearches(product, sources);

  if (await isStillCurrent(product)) {
    await queueSecondRound(product);
    await repositories.product.update(productId, { status: "ready" });
  }
}
