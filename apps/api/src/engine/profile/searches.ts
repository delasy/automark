import { type Product, type ProductQueryWithQuery, repositories } from "@huglead/db";
import type { QueryDescription } from "../fingerprint.js";
import { profileConstants } from "./constants.js";

export type SearchBucket = keyof typeof profileConstants.searchMix;
export type SearchMix = Readonly<Record<SearchBucket, number>>;

type Competitor = Product["competitors"][number];

export const BUYER_KINDS = ["asking", "complaining", "describing"] as const;
export const BUYER_SOURCES = ["reddit", "x", "linkedin"] as const;

export function liveOf(subscriptions: readonly ProductQueryWithQuery[]): ProductQueryWithQuery[] {
  return subscriptions.filter(({ droppedAt }) => droppedAt === null);
}

export function isBuyerSearch({ source, spec }: QueryDescription): boolean {
  return spec.type === "phrase" && source !== "web";
}

export function markDropped(
  subscriptions: readonly ProductQueryWithQuery[],
  queryIds: ReadonlySet<string>,
  droppedAt: Date,
): ProductQueryWithQuery[] {
  return subscriptions.map((subscription) =>
    queryIds.has(subscription.queryId) ? { ...subscription, droppedAt } : subscription,
  );
}

export async function areFirstSearchesRunning(
  organizationId: string,
  productId?: string,
): Promise<boolean> {
  return repositories.productQuery.hasStartedForReadyProduct({
    productId,
    startedAfter: new Date(Date.now() - profileConstants.firstSearchesMs),
    organizationId,
  });
}

export function watchedCompetitor({
  query: { spec },
}: {
  query: Pick<QueryDescription, "spec">;
}): string | null {
  return spec.type === "competitor" || spec.type === "followers" ? spec.domain : null;
}

export function roomIn(
  bucket: SearchBucket,
  subscriptions: readonly ProductQueryWithQuery[],
  limit: number = profileConstants.searchMix[bucket],
): number {
  const live = liveOf(subscriptions).filter(
    ({ query: { source, spec } }) => (spec.type === "phrase" ? source : spec.type) === bucket,
  );

  return Math.max(limit - live.length, 0);
}

export function competitorSearches({
  domain,
  linkedinUrl,
  xHandle,
}: Competitor): QueryDescription[] {
  const searches: QueryDescription[] = [];

  if (linkedinUrl !== null) {
    searches.push({
      source: "linkedin",
      kind: "engaging",
      spec: { type: "competitor", domain, linkedinUrl },
    });
  }

  if (xHandle !== null) {
    searches.push({ source: "x", kind: "engaging", spec: { type: "followers", domain, xHandle } });
  }

  return searches;
}
