import type { SignalQuery } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import * as z from "zod";
import { collectUsage } from "../usage.js";
import { VendorError } from "../vendor-error.js";
import { contextDevClient, maxCredits } from "../vendors/context-dev.js";
import type { NewSignal, PollResult, SignalSourceModule } from "./adapter.js";
import { contextDevPhrase } from "./context-dev-phrase.js";
import { matchesPhrase } from "./phrase-match.js";

const OPERATION = "reddit_search";
const MAX_POSTS = 100;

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

function searchWindow(since: Date): string {
  const ageMs = Date.now() - since.getTime();

  if (ageMs <= time.ONE_DAY) {
    return "day";
  }

  return ageMs <= time.ONE_WEEK ? "week" : "month";
}

function searchUrl(phrase: string, since: Date): string {
  const params = new URLSearchParams({
    q: phrase,
    type: "link",
    sort: "relevance",
    t: searchWindow(since),
  });

  return `https://www.reddit.com/search?${params.toString()}`;
}

function toSignal(
  { author, body, id, posted_at: postedAt, removed_by: removedBy, title, url }: RedditPost,
  kind: NewSignal["kind"],
): NewSignal | null {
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
    text: body ? `${title}\n\n${body}` : title,
    parentUrl: null,
    postedAt,
  };
}

async function poll({ kind, spec }: SignalQuery, since: Date): Promise<PollResult> {
  const { phrase, unquoted } = contextDevPhrase(spec, OPERATION);
  const usage = collectUsage("context_dev", OPERATION);
  const { parsed } = await contextDevClient(usage.record).request({
    operation: OPERATION,
    highestCredits: maxCredits.scrape,
    method: "POST",
    path: "/web/scrape",
    body: {
      url: searchUrl(unquoted, since),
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

  return {
    signals: parsed.data.posts
      .map((post) => toSignal(post, kind))
      .filter((signal) => signal !== null)
      .filter(({ text }) => matchesPhrase(phrase, text)),
    cursor: null,
    usage: usage.total(),
  };
}

export const redditSource: SignalSourceModule = { adapter: { source: "reddit", poll } };
