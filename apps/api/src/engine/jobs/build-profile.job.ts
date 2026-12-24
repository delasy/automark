import { MessageChannel, type Product, repositories } from "@huglead/db";
import type { EngineMessageOf } from "../messages.js";
import { lookUpCompetitors } from "../profile/competitors.js";
import { templateOrDefault } from "../profile/message-templates.js";
import { planSearches } from "../profile/plan-searches.js";
import { readSite } from "../profile/read-site.js";
import { liveOf, watchedCompetitor } from "../profile/searches.js";
import { writeProfile } from "../profile/write-profile.js";
import { gradeStoredSignals } from "../signals.js";
import { signalSources, type SignalSources } from "../sources/registry.js";
import { subscribeProduct } from "../subscriptions.js";

// set_product can start a build again while an older attempt still waits for a vendor. Every
// restart changes the row, so an attempt writes only while the row is the one it last saw.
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
  // An attempt that never finished may still watch competitors of the profile this one replaced.
  const replaced = liveOf(all).filter((search) => {
    const watched = watchedCompetitor(search);
    return watched !== null && !competitors.some(({ domain }) => domain === watched);
  });
  const subscriptions = all.filter((search) => !replaced.includes(search));
  const live = liveOf(subscriptions);

  // An earlier attempt may have failed between subscribing and grading the stored signals.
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
    await repositories.product.update(productId, { status: "ready" });
  }
}
