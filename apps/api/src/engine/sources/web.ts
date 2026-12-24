import type { SignalKind, SignalQuery } from "@huglead/db";
import * as z from "zod";
import { collectUsage } from "../usage.js";
import { contextDevClient } from "../vendors/context-dev.js";
import { parseWebUrl } from "../web-url.js";
import type { NewSignal, PollResult, SignalSourceModule } from "./adapter.js";
import { contextDevPhrase } from "./context-dev-phrase.js";
import { matchesPhrase } from "./phrase-match.js";

interface WebPage {
  url: string;
  text: string;
  postedAt: Date;
}

const OPERATION = "web_search";
const MAX_RESULTS = 20;
const EXCLUDED_DOMAINS = ["reddit.com", "x.com", "twitter.com", "linkedin.com"];
const NEWS_KINDS: ReadonlySet<SignalKind> = new Set<SignalKind>(["funding", "launch"]);

const SearchAnswerSchema = z.object({
  results: z.array(
    z.object({
      url: z.string(),
      title: z.string(),
      description: z.string(),
      published_at: z.string().pipe(z.coerce.date()).nullable(),
    }),
  ),
});

function searchIndex(kind: SignalKind, since: Date) {
  const date = { from: since.toISOString().slice(0, 10) };

  return NEWS_KINDS.has(kind)
    ? { id: "news", date }
    : { id: "web", date, excludeDomains: EXCLUDED_DOMAINS };
}

function isExcluded({ hostname }: URL): boolean {
  return EXCLUDED_DOMAINS.some((domain) => `.${hostname}`.endsWith(`.${domain}`));
}

function toSignal(
  { postedAt, text, url }: WebPage,
  kind: SignalKind,
  phrase: string,
): NewSignal | null {
  const page = parseWebUrl(url);

  if (page === null || isExcluded(page) || !matchesPhrase(phrase, text)) {
    return null;
  }

  page.hash = "";

  return {
    externalId: page.href,
    kind,
    url,
    authorName: null,
    authorHandle: null,
    authorProfileUrl: null,
    authorHeadline: null,
    companyName: null,
    companyDomain: null,
    text,
    parentUrl: null,
    postedAt,
  };
}

async function poll({ cursor, kind, spec }: SignalQuery, since: Date): Promise<PollResult> {
  const { phrase, unquoted } = contextDevPhrase(spec, OPERATION);
  const usage = collectUsage("context_dev", OPERATION);
  const { results } = await contextDevClient(usage.record).request({
    operation: OPERATION,
    method: "POST",
    path: "/search",
    body: { query: unquoted, index: searchIndex(kind, since), limit: MAX_RESULTS },
    schema: SearchAnswerSchema,
  });

  return {
    signals: results
      .map(({ description, published_at: postedAt, title, url }) =>
        postedAt === null
          ? null
          : toSignal({ postedAt, text: `${title}\n${description}`, url }, kind, phrase),
      )
      .filter((signal) => signal !== null),
    cursor,
    usage: usage.total(),
  };
}

export const webSource: SignalSourceModule = { adapter: { source: "web", poll } };
