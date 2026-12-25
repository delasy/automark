import {
  type Product,
  type ProductQueryWithQuery,
  repositories,
  type SignalQuery,
  type SignalSource,
} from "@huglead/db";
import { productLimits } from "@huglead/shared/constants";
import { competitorDomain, isSameSearch, queryFingerprint } from "../fingerprint.js";
import { signalSources, type SignalSources } from "../sources/registry.js";
import { subscribeProduct } from "../subscriptions.js";
import { cleanUntrustedText } from "../untrusted-text.js";
import { lookUpCompetitorPages, publicCompetitorDomain } from "./competitors.js";
import { profileConstants } from "./constants.js";
import { findOrganizationProduct } from "./organization-product.js";
import { phraseKey, storedPhrase } from "./search-phrase.js";
import {
  BUYER_KINDS,
  BUYER_SOURCES,
  type BuyerSource,
  competitorKey,
  competitorSearches,
  liveOf,
  roomIn,
  watchedCompetitor,
} from "./searches.js";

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

interface FoundCompetitor {
  found: Competitor | SkipReason;
  item: string;
}

interface CompetitorChange {
  competitors: Competitor[] | null;
}

interface CompetitorAddition extends CompetitorChange {
  added: Competitor[];
  refused: SkippedItem[];
}

interface StoredChange<T> {
  change: T;
  product: Product;
}

interface WantedPhrase {
  item: string;
  key: string;
  phrase: string;
}

interface PhraseOptions {
  isWantedOn?: (item: string, source: BuyerSource) => boolean;
  limits: Readonly<Record<BuyerSource, number>>;
  sources: SignalSources;
}

const SAME_TERMS_LIMIT = 500;
const STORE_TRIES = 10;

const { maxPhraseTerms, trackingLimits } = profileConstants;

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
  const wanted = cleanUntrustedText(websiteOrName, productLimits.name.MAX_LENGTH).toLowerCase();

  return (
    competitors.find(({ domain }) => domain !== null && domain === website) ??
    competitors.find(({ name }) => name.toLowerCase() === wanted)
  );
}

async function storeCompetitors<T extends CompetitorChange>(
  product: Product,
  changeOf: (known: readonly Competitor[]) => T,
): Promise<StoredChange<T>> {
  let current = product;

  for (let attempt = 0; attempt < STORE_TRIES; attempt += 1) {
    const change = changeOf(current.competitors);
    const { competitors } = change;

    if (competitors === null) {
      return { change, product: current };
    }

    const stored = await repositories.product.updateIfUnchanged(current, { competitors });

    if (stored !== null) {
      return { change, product: stored };
    }

    current = await findOrganizationProduct(product.organizationId, product.id);
  }

  throw new Error(`The competitors of product ${product.id} kept changing`);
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
      removed.add(competitorKey(competitor));
    }
  }

  if (removed.size === 0) {
    return { product, skipped };
  }

  await dropSearches(
    product,
    live.filter((search) => removed.has(watchedCompetitor(search))),
  );
  const { product: stored } = await storeCompetitors(product, (known) => ({
    competitors: known.filter((competitor) => !removed.has(competitorKey(competitor))),
  }));

  return { product: stored, skipped };
}

async function addPhrasesOn(
  source: BuyerSource,
  product: Product,
  phrases: readonly WantedPhrase[],
  subscriptions: readonly ProductQueryWithQuery[],
  { isWantedOn = () => true, limits, sources }: PhraseOptions,
): Promise<SkippedItem[]> {
  const own = subscriptions.filter(({ query }) => query.source === source);
  const live = liveOf(own);
  const missing = phrases.filter(
    ({ item, key }) => isWantedOn(item, source) && !live.some(({ query }) => hasTerms(query, key)),
  );
  const room = roomIn(source, own, limits[source]);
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
    await subscribeProduct(
      { product, source, kind, spec: { type: "phrase", phrase }, origin: "keyword" },
      new Date(),
      sources,
    );
  }

  return missing.slice(room).map(({ item }) => ({ item, source, reason: "limit_reached" }));
}

export async function addPhrases(
  product: Product,
  items: readonly string[],
  subscriptions: readonly ProductQueryWithQuery[],
  options: PhraseOptions = { limits: trackingLimits, sources: signalSources },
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
    BUYER_SOURCES.map((source) =>
      addPhrasesOn(source, product, [...phrases.values()], subscriptions, options),
    ),
  );

  return [...skipped, ...refused.flat()];
}

async function findCompetitor(
  { competitors, id: productId }: Product,
  domain: string,
): Promise<Competitor | SkipReason> {
  const known = competitors.find((competitor) => competitorKey(competitor) === domain);

  if (known !== undefined && known.linkedinUrl !== null && known.xHandle !== null) {
    return known;
  }

  if (known === undefined && competitors.length >= trackingLimits.competitor) {
    return "limit_reached";
  }

  const pages = await lookUpCompetitorPages(domain, productId);

  if (pages === null) {
    return known ?? "website_not_found";
  }

  return { ...pages, domain, name: known?.name ?? pages.name ?? domain };
}

function withKnown(found: Competitor, known: Competitor | undefined): Competitor {
  if (known === undefined) {
    return found;
  }

  return {
    name: known.name,
    domain: competitorKey(known) === found.domain ? found.domain : known.domain,
    linkedinUrl: known.linkedinUrl ?? found.linkedinUrl,
    xHandle: known.xHandle ?? found.xHandle,
  };
}

function indexOfKnown(competitors: readonly Competitor[], found: Competitor): number {
  const { linkedinUrl } = found;
  const key = competitorKey(found);
  const byPage = competitors.findIndex(
    (competitor) => linkedinUrl !== null && competitor.linkedinUrl === linkedinUrl,
  );

  return byPage === -1
    ? competitors.findIndex((competitor) => competitorKey(competitor) === key)
    : byPage;
}

function withFound(
  known: readonly Competitor[],
  results: readonly FoundCompetitor[],
): CompetitorAddition {
  const competitors = [...known];
  const added: Competitor[] = [];
  const refused: SkippedItem[] = [];

  for (const { found, item } of results) {
    if (typeof found === "string") {
      refused.push({ item, reason: found });
      continue;
    }

    const index = indexOfKnown(competitors, found);

    if (index === -1 && competitors.length >= trackingLimits.competitor) {
      refused.push({ item, reason: "limit_reached" });
    } else {
      const competitor = withKnown(found, competitors[index]);
      competitors.splice(index === -1 ? competitors.length : index, 1, competitor);
      added.push(competitor);

      if (competitor.linkedinUrl === null) {
        refused.push({ item, reason: "linkedin_page_not_found" });
      }
    }
  }

  return { added, competitors: added.length === 0 ? null : competitors, refused };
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
  const { change, product: stored } = await storeCompetitors(
    await findOrganizationProduct(product.organizationId, product.id),
    (known) => withFound(known, results),
  );
  const live = liveOf(subscriptions);
  const missing = change.added
    .flatMap(competitorSearches)
    .filter((search) => !live.some(({ query }) => isSameSearch(query, search)));

  for (const search of missing) {
    await subscribeProduct({ ...search, product });
  }

  return { product: stored, skipped: [...skipped, ...change.refused] };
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
