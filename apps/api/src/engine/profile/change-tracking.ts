import {
  type Product,
  type ProductQueryWithQuery,
  repositories,
  type SignalQuery,
  type SignalSource,
} from "@huglead/db";
import { competitorDomain, queryFingerprint } from "../fingerprint.js";
import { subscribeProduct } from "../subscriptions.js";
import { cleanUntrustedText } from "../untrusted-text.js";
import { lookUpCompetitorPage, publicCompetitorDomain } from "./competitors.js";
import { profileConstants } from "./constants.js";
import { phraseKey, storedPhrase } from "./search-phrase.js";
import { BUYER_KINDS, competitorSearches, liveOf, roomIn, watchedCompetitor } from "./searches.js";
import { findTeamProduct } from "./team-product.js";

type Competitor = Product["competitors"][number];

type SkipReason =
  | "limit_reached"
  | "linkedin_page_not_found"
  | "not_a_phrase"
  | "not_a_website"
  | "not_tracked"
  | "own_website"
  | "website_not_found";

export interface SkippedItem {
  item: string;
  reason: SkipReason;
  source?: SignalSource;
}

export interface TrackingChange {
  addCompetitors: readonly string[];
  addPhrases: readonly string[];
  removeCompetitors: readonly string[];
  removePhrases: readonly string[];
}

interface ChangedProduct {
  product: Product;
  skipped: SkippedItem[];
}

interface WantedPhrase {
  item: string;
  key: string;
  phrase: string;
}

const PHRASE_SOURCES = ["reddit", "x", "linkedin"] as const;
// Longer searches that start with the same words match too, so this leaves room for them.
const SAME_TERMS_LIMIT = 500;

const { maxPhraseTerms, nameMaxLength, trackingLimits } = profileConstants;

function hasTerms({ spec }: SignalQuery, key: string): boolean {
  return spec.type === "phrase" && phraseKey(spec.phrase) === key;
}

async function dropSearches(
  { id: productId }: Product,
  searches: Iterable<ProductQueryWithQuery>,
): Promise<void> {
  const now = new Date();

  await Promise.all(
    Array.from(searches, ({ queryId }) =>
      repositories.productQuery.drop({ now, productId, queryId }),
    ),
  );
}

async function removePhrases(
  product: Product,
  items: readonly string[],
  live: readonly ProductQueryWithQuery[],
): Promise<SkippedItem[]> {
  const skipped: SkippedItem[] = [];
  const removed = new Set<ProductQueryWithQuery>();

  for (const item of items) {
    const key = phraseKey(storedPhrase(item) ?? "");
    const searches = live.filter(({ query }) => hasTerms(query, key));

    if (searches.length === 0) {
      skipped.push({ item, reason: "not_tracked" });
    }

    for (const search of searches) {
      removed.add(search);
    }
  }

  await dropSearches(product, removed);
  return skipped;
}

function competitorNamed(
  competitors: readonly Competitor[],
  websiteOrName: string,
): Competitor | undefined {
  const website = competitorDomain(websiteOrName);
  const wanted = cleanUntrustedText(websiteOrName, nameMaxLength).toLowerCase();

  return (
    competitors.find(({ domain }) => domain === website) ??
    competitors.find(({ name }) => name.toLowerCase() === wanted)
  );
}

async function removeCompetitors(
  product: Product,
  items: readonly string[],
  live: readonly ProductQueryWithQuery[],
): Promise<ChangedProduct> {
  const skipped: SkippedItem[] = [];
  const removed = new Set<string | null>();

  for (const item of items) {
    const competitor = competitorNamed(product.competitors, item);

    if (competitor === undefined) {
      skipped.push({ item, reason: "not_tracked" });
    } else {
      removed.add(competitor.domain);
    }
  }

  if (removed.size === 0) {
    return { product, skipped };
  }

  // The list changes last: until then the competitor is still found by the same call made again.
  await dropSearches(
    product,
    live.filter((search) => removed.has(watchedCompetitor(search))),
  );
  const competitors = product.competitors.filter(({ domain }) => !removed.has(domain));

  return { product: await repositories.product.update(product.id, { competitors }), skipped };
}

async function addPhrasesOn(
  source: (typeof PHRASE_SOURCES)[number],
  product: Product,
  phrases: readonly WantedPhrase[],
  subscriptions: readonly ProductQueryWithQuery[],
): Promise<SkippedItem[]> {
  const own = subscriptions.filter(({ query }) => query.source === source);
  const live = liveOf(own);
  const missing = phrases.filter(({ key }) => !live.some(({ query }) => hasTerms(query, key)));
  const room = roomIn(source, own, trackingLimits[source]);
  const active = await repositories.signalQuery.listActiveByTerms({
    source,
    terms: missing.flatMap(({ phrase }) =>
      BUYER_KINDS.map((kind) =>
        queryFingerprint({ source, kind, spec: { type: "phrase", phrase } }),
      ),
    ),
    limit: SAME_TERMS_LIMIT,
  });
  const reusable = [...active, ...own.map(({ query }) => query)];

  for (const { key, phrase } of missing.slice(0, room)) {
    const kind = reusable.find((query) => hasTerms(query, key))?.kind ?? "asking";
    await subscribeProduct({ product, source, kind, spec: { type: "phrase", phrase } });
  }

  return missing.slice(room).map(({ item }) => ({ item, source, reason: "limit_reached" }));
}

async function addPhrases(
  product: Product,
  items: readonly string[],
  subscriptions: readonly ProductQueryWithQuery[],
): Promise<SkippedItem[]> {
  const skipped: SkippedItem[] = [];
  const phrases = new Map<string, WantedPhrase>();

  for (const item of items) {
    const phrase = storedPhrase(item);
    const key = phraseKey(phrase ?? "");

    if (phrase === null || key.split(" ").length > maxPhraseTerms) {
      skipped.push({ item, reason: "not_a_phrase" });
    } else if (!phrases.has(key)) {
      phrases.set(key, { item, key, phrase });
    }
  }

  const refused = await Promise.all(
    PHRASE_SOURCES.map((source) =>
      addPhrasesOn(source, product, [...phrases.values()], subscriptions),
    ),
  );

  return [...skipped, ...refused.flat()];
}

async function findCompetitor(
  { competitors, id: productId }: Product,
  domain: string,
): Promise<Competitor | SkipReason> {
  const known = competitors.find((competitor) => competitor.domain === domain);

  if (known !== undefined && known.linkedinUrl !== null) {
    return known;
  }

  if (known === undefined && competitors.length >= trackingLimits.competitor) {
    return "limit_reached";
  }

  const page = await lookUpCompetitorPage(domain, productId);

  return page === null
    ? "website_not_found"
    : { domain, linkedinUrl: page.linkedinUrl, name: known?.name ?? page.name ?? domain };
}

async function addCompetitors(
  product: Product,
  items: readonly string[],
  subscriptions: readonly ProductQueryWithQuery[],
): Promise<ChangedProduct> {
  const ownDomain = competitorDomain(product.url);
  const skipped: SkippedItem[] = [];
  const websites = new Map<string, string>();

  for (const item of items) {
    const domain = publicCompetitorDomain(item);

    if (domain === null) {
      skipped.push({ item, reason: "not_a_website" });
    } else if (domain === ownDomain) {
      skipped.push({ item, reason: "own_website" });
    } else if (!websites.has(domain)) {
      websites.set(domain, item);
    }
  }

  const results = await Promise.all(
    Array.from(websites, async ([domain, item]) => ({
      found: await findCompetitor(product, domain),
      item,
    })),
  );
  // Another call may have changed the list while the lookups ran, so they go into the latest one.
  const latest = await findTeamProduct(product.teamId, product.id);
  const competitors = new Map(latest.competitors.map((known) => [known.domain, known]));
  const added: Competitor[] = [];

  for (const { found, item } of results) {
    if (typeof found === "string") {
      skipped.push({ item, reason: found });
    } else if (!competitors.has(found.domain) && competitors.size >= trackingLimits.competitor) {
      skipped.push({ item, reason: "limit_reached" });
    } else {
      competitors.set(found.domain, found);
      added.push(found);

      if (found.linkedinUrl === null) {
        skipped.push({ item, reason: "linkedin_page_not_found" });
      }
    }
  }

  if (added.length === 0) {
    return { product: latest, skipped };
  }

  // The list changes first: a competitor whose search is missing shows up as not watched.
  const changed = await repositories.product.update(product.id, {
    competitors: [...competitors.values()],
  });
  const watched = new Set(liveOf(subscriptions).map(watchedCompetitor));
  const unwatched = added.filter(({ domain }) => !watched.has(domain));

  for (const search of unwatched.flatMap(competitorSearches)) {
    await subscribeProduct({ ...search, product });
  }

  return { product: changed, skipped };
}

export async function changeTracking(
  product: Product,
  change: TrackingChange,
): Promise<ChangedProduct> {
  const live = liveOf(await repositories.productQuery.listByProductId(product.id));
  const phrasesNotRemoved = await removePhrases(product, change.removePhrases, live);
  const removal = await removeCompetitors(product, change.removeCompetitors, live);

  const subscriptions = await repositories.productQuery.listByProductId(product.id);
  const [phrasesNotAdded, addition] = await Promise.all([
    addPhrases(product, change.addPhrases, subscriptions),
    addCompetitors(removal.product, change.addCompetitors, subscriptions),
  ]);

  return {
    product: addition.product,
    skipped: [...phrasesNotRemoved, ...removal.skipped, ...phrasesNotAdded, ...addition.skipped],
  };
}
