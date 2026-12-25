import { isOnboarding, MessageChannel, type Product, repositories } from "@huglead/db";
import { lookUpCompetitors, lookUpOwnPages } from "./competitors.js";
import { type TemplateDraft, templateOrDefault } from "./message-templates.js";
import { withFoundAccounts } from "./own-accounts.js";
import { readSite } from "./read-site.js";
import { isNamedAfterHost } from "./website.js";
import { writeProfile, type WrittenProfile } from "./write-profile.js";

type CompanyProfile = Pick<
  Product,
  "description" | "industry" | "keyFeatures" | "ownAccounts" | "socialProof"
>;

export type ProfileChanges = Partial<CompanyProfile & Pick<Product, "name">> &
  Pick<Product, "competitors" | "icp" | "offer" | "painPoints" | "voice">;

export async function isStillCurrent({ id, updatedAt }: Product): Promise<boolean> {
  const stored = await repositories.product.findById(id);
  return stored?.updatedAt.getTime() === updatedAt.getTime();
}

export async function findBuilding(productId: string, startedAt?: string): Promise<Product | null> {
  const product = await repositories.product.findById(productId);
  const isSameRun = startedAt === undefined || product?.updatedAt.toISOString() === startedAt;

  return product?.status === "building" && isSameRun ? product : null;
}

export async function createTemplates(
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

async function companyProfile(
  product: Product,
  profile: WrittenProfile,
): Promise<Partial<CompanyProfile>> {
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
    ownAccounts: withFoundAccounts(product.ownAccounts, {
      companyLinkedinUrl: pages?.linkedinUrl ?? null,
      companyXHandle: pages?.xHandle ?? null,
    }),
  };
}

function hasChosenLists(product: Product): boolean {
  return isOnboarding(product) && product.keywordSuggestions.length > 0;
}

function keepsCompetitors(product: Product): boolean {
  return hasChosenLists(product) || (isOnboarding(product) && product.competitors.length > 0);
}

function keepsPainPoints(product: Product): boolean {
  return hasChosenLists(product) || product.painPoints.length > 0;
}

export async function describeProduct(
  product: Product,
  write: typeof writeProfile = writeProfile,
): Promise<ProfileChanges | null> {
  const { description } = product;
  const pageText = await readSite(product);

  if (!(await isStillCurrent(product))) {
    return null;
  }

  const profile = pageText === null && description === null ? null : await write(product, pageText);

  if (profile === null) {
    return null;
  }

  const [competitors, company] = await Promise.all([
    keepsCompetitors(product)
      ? product.competitors
      : lookUpCompetitors(profile.competitors, product),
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

  return {
    ...company,
    offer: product.offer || offer,
    icp: product.icp || icp,
    voice: product.voice || voice,
    painPoints: keepsPainPoints(product) ? product.painPoints : painPoints,
    ...(isNamedAfterHost(product) ? { name } : {}),
    competitors,
  };
}

export async function storeProfile(
  product: Product,
  startedAt: string | undefined,
): Promise<Product | null> {
  const changes = await describeProduct(product);

  if (changes === null) {
    await repositories.product.updateIfUnchanged(product, { status: "needs_description" });
    return null;
  }

  if (startedAt === undefined) {
    return repositories.product.updateIfUnchanged(product, changes);
  }

  const isStored = await repositories.product.saveProgress(product, changes);
  return isStored ? { ...product, ...changes } : null;
}
