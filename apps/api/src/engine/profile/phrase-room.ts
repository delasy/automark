import type { ProductQueryWithQuery, SignalQuery } from "@huglead/db";
import { profileConstants } from "./constants.js";
import { phraseKey, storedPhrase } from "./search-phrase.js";
import { type BuyerSource, liveOf, roomIn } from "./searches.js";

export interface WantedPhrase {
  item: string;
  key: string;
  phrase: string;
}

interface SearchablePhrases {
  phrases: WantedPhrase[];
  refused: string[];
}

export interface PhraseRoomOptions {
  isWantedOn?: (item: string, source: BuyerSource) => boolean;
  limits: Readonly<Record<BuyerSource, number>>;
}

interface PhraseRoom {
  fitting: WantedPhrase[];
  refused: WantedPhrase[];
}

export function hasTerms({ spec }: Pick<SignalQuery, "spec">, key: string): boolean {
  return spec.type === "phrase" && phraseKey(spec.phrase) === key;
}

export function searchablePhrases(items: readonly string[]): SearchablePhrases {
  const refused: string[] = [];
  const phrases = new Map<string, WantedPhrase>();

  for (const item of items) {
    const phrase = storedPhrase(item);
    const key = phraseKey(phrase ?? "");

    if (phrase === null || key.split(" ").length > profileConstants.maxPhraseTerms) {
      refused.push(item);
    } else if (!phrases.has(key)) {
      phrases.set(key, { item, key, phrase });
    }
  }

  return { phrases: [...phrases.values()], refused };
}

export function phraseRoomOn(
  source: BuyerSource,
  phrases: readonly WantedPhrase[],
  subscriptions: readonly ProductQueryWithQuery[],
  { isWantedOn = () => true, limits }: PhraseRoomOptions,
): PhraseRoom {
  const own = liveOf(subscriptions).filter(({ query }) => query.source === source);
  const missing = phrases.filter(
    ({ item, key }) => isWantedOn(item, source) && !own.some(({ query }) => hasTerms(query, key)),
  );
  const room = roomIn(source, own, limits[source]);

  return { fitting: missing.slice(0, room), refused: missing.slice(room) };
}
