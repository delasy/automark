import { httpStatus, time } from "@huglead/shared/constants";
import * as z from "zod";
import { env } from "../../env.js";
import type { RecordUsage } from "../usage.js";
import { reportedStatus, usableItems } from "./vendor-answer.js";
import {
  invalidResponseError,
  isRejected,
  sendVendorRequest,
  statusError,
} from "./vendor-request.js";

const SEARCH_URL = "https://api.socialdata.tools/twitter/search";
const COST_MICROS_PER_TWEET = 200;
const MAX_TWEETS_PER_PAGE = 50;
const TIMEOUT_MS = time.THIRTY_SECONDS;

const TweetCountSchema = z
  .object({ tweets: z.array(z.unknown()) })
  .transform(({ tweets }) => tweets.length);

export const tweetSearch = { provider: "socialdata", operation: "twitter.search" } as const;

export interface TweetSearchRequest<T> {
  query: string;
  cursor: string | null;
  tweetSchema: z.ZodType<T>;
}

export interface TweetPage<T> {
  nextCursor: string | null;
  tweets: T[];
}

export async function searchTweets<T>(
  { cursor, query, tweetSchema }: TweetSearchRequest<T>,
  recordUsage: RecordUsage,
): Promise<TweetPage<T>> {
  const params = new URLSearchParams({ query, type: "Latest" });

  if (cursor !== null) {
    params.set("cursor", cursor);
  }

  const answer = await sendVendorRequest({
    ...tweetSearch,
    apiKey: env.SOCIALDATA_API_KEY,
    method: "GET",
    url: `${SEARCH_URL}?${params.toString()}`,
    maxCostMicros: MAX_TWEETS_PER_PAGE * COST_MICROS_PER_TWEET,
    timeoutMs: TIMEOUT_MS,
  });

  const { reservation } = answer;
  const counted = TweetCountSchema.safeParse(answer.body);
  const reported = reportedStatus(answer);

  if (reservation !== undefined && isRejected(reported ?? answer.status)) {
    await recordUsage({ ...tweetSearch, units: 0, costMicros: 0, reservation });
  } else if (answer.ok && (counted.success || reservation === undefined)) {
    const units = Math.max(counted.data ?? 0, 1);
    const costMicros = units * COST_MICROS_PER_TWEET;
    await recordUsage({ ...tweetSearch, units, costMicros, reservation });
  }

  if (reported === httpStatus.NOT_FOUND) {
    return { nextCursor: null, tweets: [] };
  }

  if (!answer.ok || reported !== null) {
    const status = reported ?? answer.status;
    const code = status === httpStatus.PAYMENT_REQUIRED ? "insufficient_balance" : undefined;

    throw statusError(tweetSearch, { ...answer, status }, { code });
  }

  const page = z
    .object({
      next_cursor: z.string().min(1).nullable().catch(null),
      tweets: usableItems(tweetSchema),
    })
    .safeParse(answer.body);

  if (!page.success) {
    throw invalidResponseError(tweetSearch, answer, page.error, true);
  }

  return { nextCursor: page.data.next_cursor, tweets: page.data.tweets };
}
