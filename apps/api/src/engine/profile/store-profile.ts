import {
  isOnboarding,
  MessageChannel,
  type Product,
  type ProductUpdate,
  repositories,
} from "@huglead/db";
import { lookUpCompetitors, lookUpOwnPages } from "./competitors.js";
import { type TemplateDraft, templateOrDefault } from "./message-templates.js";
import { readSite } from "./read-site.js";
import { isNamedAfterHost } from "./website.js";
import { writeProfile, type WrittenProfile } from "./write-profile.js";

export async function isStillCurrent({ id, updatedAt }: Product): Promise<boolean> {
  const stored = await repositories.product.findById(id);
  return stored?.updatedAt.getTime() === updatedAt.getTime();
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

function keepsCompetitors(product: Product): boolean {
  return isOnboarding(product) && product.competitors.length > 0;
}

export async function storeProfile(product: Product): Promise<Product | null> {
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
