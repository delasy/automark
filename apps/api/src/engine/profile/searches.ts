import type { Product, ProductQueryWithQuery } from "@huglead/db";
import type { QueryDescription } from "../fingerprint.js";
import { profileConstants } from "./constants.js";

export type SearchBucket = keyof typeof profileConstants.searchMix;

type Competitor = Product["competitors"][number];

export const BUYER_KINDS = ["asking", "complaining", "describing"] as const;

export function liveOf(subscriptions: readonly ProductQueryWithQuery[]): ProductQueryWithQuery[] {
  return subscriptions.filter(({ droppedAt }) => droppedAt === null);
}

export function watchedCompetitor({ query: { spec } }: ProductQueryWithQuery): string | null {
  return spec.type === "competitor" ? spec.domain : null;
}

export function roomIn(
  bucket: SearchBucket,
  subscriptions: readonly ProductQueryWithQuery[],
  limit: number = profileConstants.searchMix[bucket],
): number {
  const live = liveOf(subscriptions).filter(
    ({ query: { source, spec } }) => (spec.type === "competitor" ? spec.type : source) === bucket,
  );

  return Math.max(limit - live.length, 0);
}

export function competitorSearches({ domain, linkedinUrl }: Competitor): QueryDescription[] {
  return linkedinUrl === null
    ? []
    : [
        {
          source: "linkedin",
          kind: "engaging",
          spec: { type: "competitor", domain, linkedinUrl },
        },
      ];
}
