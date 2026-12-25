import { type Product, type ProductQueryOrigin, repositories, type SignalQuery } from "@huglead/db";
import { engineConstants } from "./constants.js";
import { dispatchQueries } from "./dispatcher.js";
import { type QueryDescription, queryFingerprint } from "./fingerprint.js";
import { gradeStoredSignals } from "./signals.js";
import { signalSources, type SignalSources } from "./sources/registry.js";

export interface SubscribeInput extends QueryDescription {
  origin?: ProductQueryOrigin;
  product: Pick<Product, "id" | "organizationId">;
}

interface Subscription {
  created: boolean;
  query: SignalQuery;
  subscribed: boolean;
}

export async function subscribeProduct(
  { kind, origin = "planned", product, source, spec }: SubscribeInput,
  now: Date = new Date(),
  sources: SignalSources = signalSources,
): Promise<Subscription> {
  const { created, query: found } = await repositories.signalQuery.createIfAbsent({
    fingerprint: queryFingerprint({ kind, source, spec }),
    intervalMinutes:
      spec.type === "followers"
        ? engineConstants.followersIntervalMinutes
        : engineConstants.defaultIntervalMinutes[source],
    kind,
    nextRunAt: now,
    source,
    spec,
  });
  const target = { now, productId: product.id, queryId: found.id };

  const subscribed = await repositories.productQuery.subscribe({
    ...target,
    origin: spec.type === "phrase" ? origin : "competitor",
    organizationId: product.organizationId,
  });
  const reactivated = await repositories.signalQuery.activateIfStopped(found.id, now);
  const query: SignalQuery = reactivated ? { ...found, status: "active", nextRunAt: now } : found;

  await gradeStoredSignals(target);

  if ((created || reactivated) && sources.enabled().includes(source)) {
    await dispatchQueries([query], now);
  }

  return { created, query, subscribed };
}
