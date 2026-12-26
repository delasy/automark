import { type Product, repositories } from "@huglead/db";
import { enqueueAll } from "./enqueue.js";
import { missingEvents } from "./profile/buying-events.js";
import { liveOf } from "./profile/searches.js";

async function missesEvent(product: Product): Promise<boolean> {
  const live = liveOf(await repositories.productQuery.listByProductId(product.id));
  return missingEvents(product, live).length > 0;
}

export async function planMissingEvents(): Promise<void> {
  const productIds: string[] = [];

  for (const product of await repositories.product.listPayingWithChosenEvents()) {
    if (await missesEvent(product)) {
      productIds.push(product.id);
    }
  }

  await enqueueAll(productIds.map((productId) => ({ type: "events.plan", productId })));
}
