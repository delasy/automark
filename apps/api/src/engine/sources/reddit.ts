import type { SignalQuery } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import * as z from "zod";
import { reportError } from "../../lib/error-reporting.js";
import { engineConstants } from "../constants.js";
import { BudgetRefusedError } from "../preview/unpaid-run.js";
import { usageRecorder } from "../usage.js";
import { VendorError } from "../vendor-error.js";
import { contextDevClient, maxCredits } from "../vendors/context-dev.js";
import type { NewSignal, PollResult, SignalSourceModule } from "./adapter.js";
import { contextDevPhrase } from "./context-dev-phrase.js";
import { matchesPhrase } from "./phrase-match.js";

const OPERATION = "reddit_search";
const ALREADY_RECORDED = {
  provider: "context_dev",
  operation: OPERATION,
  units: 0,
  costMicros: 0,
} as const;
const MAX_POSTS = 100;
const MAX_FIRST_READS = 3;

const RETRYABLE_ERROR_CODES: ReadonlySet<string | null | undefined> = new Set([
  "INTERNAL_ERROR",
  "REQUEST_TIMEOUT",
  "WEBSITE_ACCESS_ERROR",
  "WEBSITE_BLOCKED",
]);

const PostSchema = z.object({
  id: z.string(),
  title: z.string(),
  body: z.string().nullable(),
  url: z.string(),
  author: z.string().nullable(),
  posted_at: z.string().pipe(z.coerce.date()),
  removed_by: z.string().nullable(),
});

const SearchAnswerSchema = z.object({
  parsed: z.discriminatedUnion("success", [
    z.object({ success: z.literal(true), data: z.object({ posts: z.array(PostSchema) }) }),
    z.object({ success: z.literal(false), error_code: z.string().nullish() }),
  ]),
});

type RedditPost = z.infer<typeof PostSchema>;
type SearchWindow = "day" | "month" | "week";

function searchWindow(since: Date): SearchWindow {
  const ageMs = Date.now() - since.getTime();

  if (ageMs <= time.ONE_DAY) {
    return "day";
  }

  return ageMs <= time.ONE_WEEK ? "week" : "month";
}

function searchUrl(phrase: string, window: SearchWindow): string {
  const params = new URLSearchParams({
    q: phrase,
    type: "link",
    sort: "relevance",
    t: window,
  });

  return `https://www.reddit.com/search?${params.toString()}`;
}

function textOf({ body, title }: RedditPost): string {
  return body ? `${title}\n\n${body}` : title;
}

function toSignal(post: RedditPost, kind: NewSignal["kind"]): NewSignal | null {
  const { author, id, posted_at: postedAt, removed_by: removedBy, url } = post;

  if (!author || removedBy !== null) {
    return null;
  }

  return {
    externalId: id,
    kind,
    url,
    authorName: null,
    authorHandle: author,
    authorProfileUrl: `https://www.reddit.com/user/${author}`,
    authorHeadline: null,
    companyName: null,
    companyDomain: null,
    text: textOf(post),
    parentUrl: null,
    postedAt,
  };
}

async function readPosts(
  { id: queryId, spec }: SignalQuery,
  window: SearchWindow,
): Promise<RedditPost[]> {
  const { phrase, unquoted } = contextDevPhrase(spec, OPERATION);
  const { parsed } = await contextDevClient(usageRecorder({ queryId })).request({
    operation: OPERATION,
    highestCredits: maxCredits.scrape,
    method: "POST",
    path: "/web/scrape",
    body: {
      url: searchUrl(unquoted, window),
      formats: { parse: true },
      parseParams: { type: "prebuilt", parser: "reddit-search", limit: MAX_POSTS },
      maxAgeMs: 0,
    },
    schema: SearchAnswerSchema,
  });

  if (!parsed.success) {
    const { error_code: code } = parsed;

    throw new VendorError(`context_dev ${OPERATION} could not read Reddit: ${code ?? "no code"}`, {
      provider: "context_dev",
      retryable: RETRYABLE_ERROR_CODES.has(code),
      code,
    });
  }

  return parsed.data.posts.filter((post) => matchesPhrase(phrase, textOf(post)));
}

async function readOlderPosts(query: SignalQuery): Promise<RedditPost[] | null> {
  try {
    return await readPosts(query, "month");
  } catch (err) {
    if (!(err instanceof BudgetRefusedError)) {
      reportError(err, { extra: { phase: "reddit_older_posts", queryId: query.id } });
    }

    return null;
  }
}

async function poll(query: SignalQuery, since: Date): Promise<PollResult> {
  const window = searchWindow(since);
  const recent = await readPosts(query, window === "month" ? "week" : window);
  const isSparse = window === "month" && recent.length < engineConstants.enoughRecentPosts;
  const older = isSparse ? await readOlderPosts(query) : [];
  const posts = new Map([...recent, ...(older ?? [])].map((post) => [post.id, post]));

  return {
    signals: [...posts.values()]
      .map((post) => toSignal(post, query.kind))
      .filter((signal) => signal !== null),
    cursor: null,
    isPartial: older === null && query.runCount + 1 < MAX_FIRST_READS,
    usage: ALREADY_RECORDED,
  };
}

export const redditSource: SignalSourceModule = { adapter: { source: "reddit", poll } };
