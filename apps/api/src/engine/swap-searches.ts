import { type BuyerSearch, type Product, repositories } from "@huglead/db";
import type { QueryDescription } from "./fingerprint.js";
import { isBuyerSearch } from "./profile/searches.js";
import { subscribeProduct } from "./subscriptions.js";

export type SwappableSearch = Pick<BuyerSearch, "gradedCount" | "queryId" | "source">;

interface SearchSwap {
  old: readonly SwappableSearch[];
  planned: readonly QueryDescription[];
  product: Product;
  replacements: Map<string, string>;
  subscribedAt: Date;
}

export async function swapOneForOne({
  old,
  planned,
  product,
  replacements,
  subscribedAt,
}: SearchSwap): Promise<void> {
  const mostGradedFirst = old.toSorted((left, right) => right.gradedCount - left.gradedCount);

  for (const search of planned.filter(isBuyerSearch)) {
    const next = mostGradedFirst.find(
      ({ queryId, source }) => source === search.source && !replacements.has(queryId),
    );

    if (next !== undefined) {
      const { queryId } = next;
      const { query, subscribed } = await subscribeProduct({ ...search, product }, subscribedAt);

      if (subscribed) {
        replacements.set(queryId, query.id);
        await repositories.productQuery.drop({
          leadCount: 0,
          now: new Date(),
          productId: product.id,
          queryId,
        });
      }
    }
  }
}
