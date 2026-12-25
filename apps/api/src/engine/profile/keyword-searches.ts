import { type Product, type ProductQueryWithQuery, repositories } from "@huglead/db";
import { previewConstants } from "../preview/constants.js";
import { wasDroppedForRejections } from "../rejected-searches.js";
import type { SignalSources } from "../sources/registry.js";
import { addPhrases } from "./change-tracking.js";
import { profileConstants } from "./constants.js";
import { type BuyerSource, isChosenKeyword } from "./searches.js";

interface KeywordStart {
  isPreview: boolean;
  sources: SignalSources;
}

interface KeywordOptions {
  addedAgain?: AddedKeywords;
  isPreview?: boolean;
  sources: SignalSources;
}

interface AddedKeywords {
  addedAt: Date;
  keywords: string[];
}

const { linkedin, reddit, x } = previewConstants.searchMix;

const PREVIEW_KEYWORDS = {
  reddit: Math.ceil(reddit / 2),
  x: Math.ceil(x / 2),
  linkedin: Math.ceil(linkedin / 2),
} as const;
const NOTHING_ADDED: AddedKeywords = { addedAt: new Date(0), keywords: [] };

async function mayReturn(
  { droppedAt, productId, query, queryId }: ProductQueryWithQuery,
  { addedAt, keywords }: AddedKeywords,
): Promise<boolean> {
  return (
    droppedAt !== null &&
    isChosenKeyword({ keywords }, query) &&
    (droppedAt < addedAt || !(await wasDroppedForRejections({ droppedAt, productId, queryId })))
  );
}

export async function addKeywordSearches(
  product: Product,
  subscriptions: readonly ProductQueryWithQuery[],
  { addedAgain = NOTHING_ADDED, isPreview = false, sources }: KeywordOptions,
): Promise<void> {
  const { keywords } = product;
  const known = subscriptions.filter(({ query }) => isChosenKeyword(product, query));
  const returning = await Promise.all(known.map((search) => mayReturn(search, addedAgain)));
  const settled = known.filter((_, index) => returning[index] === false);

  function isWantedOn(keyword: string, source: BuyerSource): boolean {
    const searches = known.filter(({ query }) => isChosenKeyword({ keywords: [keyword] }, query));
    const isStopped =
      searches.length > 0 &&
      searches.every((search) => search.droppedAt !== null && settled.includes(search));

    return (
      !isStopped &&
      !searches.some((search) => search.query.source === source && settled.includes(search))
    );
  }

  await addPhrases(product, keywords, subscriptions, {
    isWantedOn,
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
