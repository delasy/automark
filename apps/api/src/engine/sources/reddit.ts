import type { SignalQuery } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import * as z from "zod";
import { collectUsage } from "../usage.js";
import { VendorError } from "../vendor-error.js";
import { contextDevClient } from "../vendors/context-dev.js";
import type { NewSignal, PollResult, SignalSourceModule } from "./adapter.js";
import { matchesPhrase } from "./phrase-match.js";

const OPERATION = "reddit_search";
const MAX_POSTS = 100;
const DOUBLE_QUOTES = /["\u201C\u201D]/g;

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

function searchUrl(phrase: string, since: Date): string {
  const params = new URLSearchParams({
    q: phrase.replace(DOUBLE_QUOTES, ""),
    type: "link",
    sort: "new",
    t: Date.now() - since.getTime() <= time.ONE_DAY ? "day" : "week",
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
  if (spec.type !== "phrase") {
    throw new VendorError(`context_dev ${OPERATION} takes a phrase, not a ${spec.type}`, {
      provider: "context_dev",
      retryable: false,
      code: "unsupported_query",
    });
  }

  const { phrase } = spec;
  const usage = collectUsage("context_dev", OPERATION);
  const { parsed } = await contextDevClient(usage.record).request({
    operation: OPERATION,
    method: "POST",
    path: "/web/scrape",
    body: {
      url: searchUrl(phrase, since),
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
