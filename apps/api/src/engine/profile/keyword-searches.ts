import { type Product, type ProductQueryWithQuery, repositories } from "@huglead/db";
import { previewConstants } from "../preview/constants.js";
import type { SignalSources } from "../sources/registry.js";
import { addPhrases } from "./change-tracking.js";
import { profileConstants } from "./constants.js";
import { type AddedKeywords, keywordWishes } from "./keyword-room.js";

interface KeywordStart {
  isPreview: boolean;
  sources: SignalSources;
}

interface KeywordOptions {
  addedAgain?: AddedKeywords;
  isPreview?: boolean;
  sources: SignalSources;
}

const { linkedin, reddit, x } = previewConstants.searchMix;

const PREVIEW_KEYWORDS = {
  reddit: Math.ceil(reddit / 2),
  x: Math.ceil(x / 2),
  linkedin: Math.ceil(linkedin / 2),
} as const;

export async function addKeywordSearches(
  product: Product,
  subscriptions: readonly ProductQueryWithQuery[],
  { addedAgain, isPreview = false, sources }: KeywordOptions,
): Promise<void> {
  await addPhrases(product, product.keywords, subscriptions, {
    isWantedOn: await keywordWishes(product, subscriptions, addedAgain),
    limits: isPreview ? PREVIEW_KEYWORDS : profileConstants.trackingLimits,
    sources,
  });
}

export async function startKeywordSearches(
  product: Product,
  subscriptions: ProductQueryWithQuery[],
  options: KeywordStart,
): Promise<ProductQueryWithQuery[]> {
  if (product.keywords.length === 0) {
    return subscriptions;
  }

  await addKeywordSearches(product, subscriptions, options);
  return repositories.productQuery.listByProductId(product.id);
}
