import {
  isOnboarding,
  MessageChannel,
  type Product,
  type ProductUpdate,
  repositories,
  type UnpaidRunKind,
} from "@huglead/db";
import { enqueue } from "../enqueue.js";
import type { EngineMessageOf } from "../messages.js";
import { hasTimeToSearch, previewConstants } from "../preview/constants.js";
import { enqueueWaitingLeads } from "../preview/resume-paid-work.js";
import { BudgetRefusedError, currentUnpaidRun } from "../preview/unpaid-run.js";
import { missingEvents } from "../profile/buying-events.js";
import { lookUpCompetitors, lookUpOwnPages } from "../profile/competitors.js";
import { profileConstants } from "../profile/constants.js";
import { type TemplateDraft, templateOrDefault } from "../profile/message-templates.js";
import { planSearches } from "../profile/plan-searches.js";
import { readSite } from "../profile/read-site.js";
import { isBuyerSearch, liveOf, type SearchMix, watchedCompetitor } from "../profile/searches.js";
import { isNamedAfterHost } from "../profile/website.js";
import { writeProfile, type WrittenProfile } from "../profile/write-profile.js";
import { gradeStoredSignals } from "../signals.js";
import { signalSources, type SignalSources } from "../sources/registry.js";
import { subscribeProduct } from "../subscriptions.js";

async function isStillCurrent({ id, updatedAt }: Product): Promise<boolean> {
  const stored = await repositories.product.findById(id);
  return stored?.updatedAt.getTime() === updatedAt.getTime();
}

function mayStartSearches({ previewEndsAt }: Product): boolean {
  return currentUnpaidRun() === undefined || hasTimeToSearch(previewEndsAt, new Date());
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

async function companyProfile(product: Product, profile: WrittenProfile): Promise<ProductUpdate> {
  const { description, id: productId, url } = product;

  if (!isOnboarding(product) || description !== null || url === null) {
    return {};
  }

  const pages = await lookUpOwnPages(url, productId);

  return {
    description: profile.description || null,
    industry: profile.industry,
    keyFeatures: profile.keyFeatures,
    socialProof: profile.socialProof,
    ownAccounts: {
      ...product.ownAccounts,
      companyLinkedinUrl: pages?.linkedinUrl ?? null,
      companyXHandle: pages?.xHandle ?? null,
    },
  };
}

async function storeProfile(product: Product): Promise<Product | null> {
  const { description } = product;
  const pageText = await readSite(product);

  if (!(await isStillCurrent(product))) {
    return null;
  }

  const profile =
    pageText === null && description === null ? null : await writeProfile(product, pageText);

  if (profile === null) {
    await repositories.product.updateIfUnchanged(product, { status: "needs_description" });
    return null;
  }

  const [competitors, company] = await Promise.all([
    lookUpCompetitors(profile.competitors, product),
    companyProfile(product, profile),
  ]);

  if (!(await isStillCurrent(product))) {
    return null;
  }

  const { icp, name, offer, painPoints, templates, voice } = profile;

  if (isOnboarding(product)) {
    await repositories.messageTemplate.deleteByProductId(product.id);
  }

  await createTemplates(product, templates);

  return repositories.product.updateIfUnchanged(product, {
    ...company,
    offer,
    icp: product.icp || icp,
    voice: product.voice || voice,
    painPoints: product.painPoints.length > 0 ? product.painPoints : painPoints,
    ...(isNamedAfterHost(product) ? { name } : {}),
    competitors,
  });
}

async function startSearches(
  product: Product,
  sources: SignalSources,
  mix: SearchMix,
): Promise<void> {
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

async function stopRefusedBuild(productId: string): Promise<void> {
  const product = await repositories.product.findById(productId);

  if (product?.status === "building") {
    await repositories.product.updateIfUnchanged(product, {
      status: product.offer === "" ? "needs_description" : "ready",
    });
  }
}

async function build(found: Product, sources: SignalSources): Promise<void> {
  const product = found.offer === "" ? await storeProfile(found) : found;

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
  { productId }: EngineMessageOf<"profile.build">,
  sources: SignalSources = signalSources,
): Promise<void> {
  const found = await repositories.product.findById(productId);

  if (found?.status !== "building") {
    return;
  }

  try {
    await build(found, sources);
  } catch (err) {
    if (err instanceof BudgetRefusedError) {
      await stopRefusedBuild(productId);
    }

    throw err;
  }
}
