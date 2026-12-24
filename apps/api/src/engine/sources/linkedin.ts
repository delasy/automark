import type { SignalQuery } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { engineConstants } from "../constants.js";
import { usageRecorder } from "../usage.js";
import { tregClient } from "../vendors/treg.js";
import type { NewSignal, SignalSourceAdapter } from "./adapter.js";
import { searchLinkedInThroughApify } from "./linkedin-apify.js";
import { type LinkedInSearch, toLinkedInSignal } from "./linkedin-post.js";
import { POST_SEARCH_ENDPOINT, searchLinkedInThroughTreg } from "./linkedin-treg.js";
import { containsPhrase, searchWords } from "./phrase-check.js";
import { type SourceProviders, switchProviders } from "./provider-switch.js";

const MAX_QUEUE_DELAY_MS = time.ONE_HOUR;
const DAILY_RUN_MAX_AGE_MS = time.ONE_DAY + engineConstants.pollOverlapMs + MAX_QUEUE_DELAY_MS;

const ALREADY_RECORDED = {
  provider: "treg",
  operation: POST_SEARCH_ENDPOINT,
  units: 0,
  costMicros: 0,
} as const;

const providers: SourceProviders = {
  source: "linkedin",
  primary: "treg",
  backupSecret: "APIFY_TOKEN",
};

async function pollPhrase(query: SignalQuery, phrase: string, since: Date): Promise<NewSignal[]> {
  const recordUsage = usageRecorder({ queryId: query.id });
  const isDailyRun = Date.now() - since.getTime() <= DAILY_RUN_MAX_AGE_MS;
  const search: LinkedInSearch = {
    words: searchWords(phrase),
    postedLimit: isDailyRun ? "24h" : "week",
  };
  const posts = await switchProviders(providers, {
    primary: async () => searchLinkedInThroughTreg(search, tregClient(query, recordUsage)),
    backup: async () => searchLinkedInThroughApify(search, recordUsage),
    empty: [],
  });

  return posts
    .filter(({ content }) => containsPhrase(content, phrase))
    .map((post) => toLinkedInSignal(post, query.kind));
}

export const adapter: SignalSourceAdapter = {
  source: "linkedin",
  poll: async (query, since) => {
    const { cursor, spec } = query;
    const signals = spec.type === "competitor" ? [] : await pollPhrase(query, spec.phrase, since);

    return { signals, cursor, usage: ALREADY_RECORDED };
  },
};
