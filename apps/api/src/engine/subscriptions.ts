import { type Product, type ProductQueryOrigin, repositories, type SignalQuery } from "@huglead/db";
import { engineConstants } from "./constants.js";
import { dispatchQueries } from "./dispatcher.js";
import {
  exactFingerprint,
  isSameSearch,
  type QueryDescription,
  queryFingerprint,
} from "./fingerprint.js";
import { liveOf, replacesSearch, watchedCompetitor } from "./profile/searches.js";
import { gradeStoredSignals } from "./signals.js";
import { signalSources, type SignalSources } from "./sources/registry.js";

export interface SubscribeInput extends QueryDescription {
  origin?: ProductQueryOrigin;
  product: Pick<Product, "id" | "organizationId">;
}

type FoundQuery = Awaited<ReturnType<typeof repositories.signalQuery.createIfAbsent>>;

interface Subscription {
  created: boolean;
  query: SignalQuery;
  subscribed: boolean;
}

function firstInterval({ source, spec }: Pick<QueryDescription, "source" | "spec">): number {
  switch (spec.type) {
    case "people":
    case "jobs":
      return engineConstants.eventIntervalMinutes;
    case "followers":
    case "own_followers":
      return engineConstants.followersIntervalMinutes;
    case "own_mentions":
      return engineConstants.ownMentionsIntervalMinutes;
    default:
      return engineConstants.defaultIntervalMinutes[source];
  }
}

async function findOrCreateQuery(search: QueryDescription, nextRunAt: Date): Promise<FoundQuery> {
  const { kind, source, spec } = search;
  const query = { intervalMinutes: firstInterval(search), kind, nextRunAt, source, spec };
  const shared = await repositories.signalQuery.createIfAbsent({
    ...query,
    fingerprint: queryFingerprint(search),
  });

  return isSameSearch(shared.query, search)
    ? shared
    : repositories.signalQuery.createIfAbsent({ ...query, fingerprint: exactFingerprint(search) });
}

async function dropReplaced(search: QueryDescription, productId: string, now: Date): Promise<void> {
  const live = liveOf(await repositories.productQuery.listByProductId(productId));

  await Promise.all(
    live
      .filter((subscription) => replacesSearch(search, subscription))
      .map(({ queryId }) => repositories.productQuery.drop({ now, productId, queryId })),
  );
}

export async function subscribeProduct(
  { kind, origin = "planned", product, source, spec }: SubscribeInput,
  now: Date = new Date(),
  sources: SignalSources = signalSources,
): Promise<Subscription> {
  const search: QueryDescription = { kind, source, spec };
  const { created, query: found } = await findOrCreateQuery(search, now);
  const target = { now, productId: product.id, queryId: found.id };
  const isCompetitor = watchedCompetitor({ query: search }) !== null;

  if (isCompetitor) {
    await dropReplaced(search, product.id, now);
  }

  const subscribed = await repositories.productQuery.subscribe({
    ...target,
    origin: isCompetitor ? "competitor" : origin,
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
