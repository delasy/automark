import type { Product, ProductQueryWithQuery } from "@huglead/db";
import { wasDroppedForRejections } from "../rejected-searches.js";
import { profileConstants } from "./constants.js";
import { phraseRoomOn, searchablePhrases } from "./phrase-room.js";
import { BUYER_SOURCES, type BuyerSource, isChosenKeyword } from "./searches.js";

export interface AddedKeywords {
  addedAt: Date;
  keywords: string[];
}

type KeywordWishes = (keyword: string, source: BuyerSource) => boolean;

export interface KeywordWithoutRoom {
  keyword: string;
  sources: BuyerSource[];
}

const NOTHING_ADDED: AddedKeywords = { addedAt: new Date(0), keywords: [] };

async function mayReturn(
  { droppedAt, productId, query, queryId, subscribedAt }: ProductQueryWithQuery,
  { addedAt, keywords }: AddedKeywords,
): Promise<boolean> {
  if (droppedAt === null) {
    return false;
  }

  const isWantedAgain = subscribedAt > droppedAt;

  return (
    isWantedAgain ||
    (isChosenKeyword({ keywords }, query) &&
      (droppedAt < addedAt || !(await wasDroppedForRejections({ droppedAt, productId, queryId }))))
  );
}

function lastDropped(
  searches: readonly ProductQueryWithQuery[],
): ProductQueryWithQuery | undefined {
  return searches.toSorted((left, right) => Number(right.droppedAt) - Number(left.droppedAt))[0];
}

export async function keywordWishes(
  product: Product,
  subscriptions: readonly ProductQueryWithQuery[],
  addedAgain: AddedKeywords = NOTHING_ADDED,
): Promise<KeywordWishes> {
  const known = subscriptions.filter(({ query }) => isChosenKeyword(product, query));
  const returning = await Promise.all(known.map((search) => mayReturn(search, addedAgain)));
  const settled = known.filter((_, index) => returning[index] === false);

  return (keyword, source) => {
    const searches = known.filter(({ query }) => isChosenKeyword({ keywords: [keyword] }, query));
    const last = lastDropped(searches);
    const isStopped =
      last !== undefined &&
      settled.includes(last) &&
      searches.every(({ droppedAt }) => droppedAt !== null);

    return (
      !isStopped &&
      !searches.some((search) => search.query.source === source && settled.includes(search))
    );
  };
}

export async function keywordsWithoutRoom(
  product: Product,
  subscriptions: readonly ProductQueryWithQuery[],
): Promise<KeywordWithoutRoom[]> {
  const isWantedOn = await keywordWishes(product, subscriptions);
  const { phrases } = searchablePhrases(product.keywords);
  const refused = BUYER_SOURCES.flatMap((source) =>
    phraseRoomOn(source, phrases, subscriptions, {
      isWantedOn,
      limits: profileConstants.trackingLimits,
    }).refused.map(({ item }) => ({ keyword: item, source })),
  );

  return product.keywords.flatMap((keyword) => {
    const sources = refused.filter((entry) => entry.keyword === keyword);
    return sources.length === 0 ? [] : [{ keyword, sources: sources.map(({ source }) => source) }];
  });
}
