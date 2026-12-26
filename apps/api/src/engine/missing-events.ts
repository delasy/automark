import { BuyingEvent, type Product, repositories } from "@huglead/db";
import { enqueueAll } from "./enqueue.js";
import type { EngineMessageOf } from "./messages.js";
import { eventsOf, missingEvents } from "./profile/buying-events.js";

async function eventsToPlan(product: Product): Promise<BuyingEvent[]> {
  const subscriptions = await repositories.productQuery.listByProductId(product.id);

  return missingEvents(
    product,
    subscriptions.filter(
      ({ droppedAt, query }) => droppedAt === null || eventsOf(query).includes(BuyingEvent.funding),
    ),
  );
}

export async function planMissingEvents(): Promise<void> {
  const messages: EngineMessageOf<"events.plan">[] = [];

  for (const product of await repositories.product.listPayingWithChosenEvents()) {
    const events = await eventsToPlan(product);

    if (events.length > 0) {
      messages.push({ type: "events.plan", events, productId: product.id });
    }
  }

  await enqueueAll(messages);
}
