import { time } from "@huglead/shared/constants";
import * as z from "zod";
import type { RecordUsage } from "../usage.js";
import { searchTweets } from "../vendors/socialdata.js";
import { type XPage, type XPost, xPostFields, type XSearch } from "./x-post.js";

const TweetSchema = z
  .object({
    id_str: xPostFields.id,
    full_text: xPostFields.text,
    in_reply_to_status_id_str: xPostFields.parentId,
    in_reply_to_screen_name: xPostFields.parentHandle,
    tweet_created_at: z.iso.datetime({ offset: true }),
    user: z.object({
      name: xPostFields.name,
      screen_name: xPostFields.handle,
      description: xPostFields.bio,
    }),
  })
  .transform(({ user, ...tweet }): XPost => ({
    id: tweet.id_str,
    handle: user.screen_name,
    name: user.name,
    bio: user.description,
    text: tweet.full_text,
    parentId: tweet.in_reply_to_status_id_str,
    parentHandle: tweet.in_reply_to_screen_name,
    postedAt: new Date(tweet.tweet_created_at),
  }));

export async function searchSocialData(
  { newestId, since, words }: XSearch,
  pageCursor: string | null,
  recordUsage: RecordUsage,
): Promise<XPage> {
  const start =
    newestId === null
      ? `since_time:${String(Math.floor(since.getTime() / time.ONE_SECOND))}`
      : `since_id:${newestId}`;
  const { nextCursor, tweets: posts } = await searchTweets(
    { query: `${words} ${start}`, cursor: pageCursor, tweetSchema: TweetSchema },
    recordUsage,
  );

  return { nextCursor, posts };
}
