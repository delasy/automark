import { type BuyingEvent, type Product, repositories, type SignalQuery } from "@huglead/db";
import { reportError } from "../lib/error-reporting.js";
import { engineConstants } from "./constants.js";
import { isEventOn } from "./profile/buying-events.js";
import { type TregClient, tregClient } from "./vendors/treg.js";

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

async function settle(
  reservation: string,
  cost: { costMicros: number; units: number },
): Promise<void> {
  try {
    await repositories.providerUsage.settleCost(reservation, cost);
  } catch (err) {
    reportError(err, { extra: { phase: "event_read_cost", reservation, ...cost } });
  }
}

export async function startEventRead(
  query: Pick<SignalQuery, "id" | "nextRunAt">,
  { calls, events, item, maxCostMicros, monthlyMaxMicros, operation, productId }: EventReadInput,
): Promise<EventRead | null> {
  const product = await repositories.product.findById(productId);

  if (product?.status !== "ready" || !events.some((event) => isEventOn(product, event))) {
    return null;
  }

  const now = new Date();
  const reservation = `event:${query.id}:${String(query.nextRunAt.getTime())}:${String(item)}`;
  const isReserved = await repositories.providerUsage.reserveOrganizationCost({
    capMicros: monthlyMaxMicros,
    id: reservation,
    maxCostMicros,
    now,
    operation,
    productId,
    provider: "treg",
    queryId: query.id,
    since: new Date(now.getTime() - engineConstants.eventBudgetWindowMs),
  });

  if (!isReserved) {
    return null;
  }

  const cost = { costMicros: maxCostMicros, units: 0 };
  const treg: TregClient = tregClient(query, async ({ costMicros, units }) => {
    const isPaidNow = costMicros > 0 && !treg.isReplay();
    cost.costMicros -= isPaidNow ? maxCostMicros / calls - costMicros : 0;
    cost.units += units;
    await settle(reservation, cost);
  });

  return { product, treg };
}
