import { httpStatus, time } from "@huglead/shared/constants";
import * as z from "zod";
import { env } from "../../env.js";
import type { RecordUsage } from "../usage.js";
import { reportedStatus, usableItems } from "./vendor-answer.js";
import { invalidResponseError, sendVendorRequest, statusError } from "./vendor-request.js";

const SEARCH_URL = "https://api.socialdata.tools/twitter/search";
const COST_MICROS_PER_TWEET = 200;
const TIMEOUT_MS = time.THIRTY_SECONDS;

const TweetCountSchema = z
  .object({ tweets: z.array(z.unknown()) })
  .transform(({ tweets }) => tweets.length)
  .catch(0);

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
    timeoutMs: TIMEOUT_MS,
  });

  if (answer.ok) {
    const units = Math.max(TweetCountSchema.parse(answer.body), 1);
    await recordUsage({ ...tweetSearch, units, costMicros: units * COST_MICROS_PER_TWEET });
  }

  const reported = reportedStatus(answer);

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
