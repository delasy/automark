import { type BuyingEvent, type Product, repositories, type SignalQuery } from "@huglead/db";
import { isEventOn } from "./profile/buying-events.js";
import { reservedTreg } from "./reserved-treg.js";
import type { TregClient } from "./vendors/treg.js";

interface EventReadInput {
  calls: number;
  events: readonly BuyingEvent[];
  item: number;
  maxCostMicros: number;
  monthlyMaxMicros: number;
  operation: string;
  productId: string;
}

export interface EventRead {
  product: Product;
  treg: TregClient;
}

export async function startEventRead(
  query: Pick<SignalQuery, "id" | "nextRunAt">,
  { events, item, productId, ...budget }: EventReadInput,
): Promise<EventRead | null> {
  const product = await repositories.product.findById(productId);

  if (product?.status !== "ready" || !events.some((event) => isEventOn(product, event))) {
    return null;
  }

  const treg = await reservedTreg({
    ...budget,
    attempt: query,
    productId,
    queryId: query.id,
    reservation: `event:${query.id}:${String(query.nextRunAt.getTime())}:${String(item)}`,
  });

  return treg === null ? null : { product, treg };
}
