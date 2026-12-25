import type { SignalQuery } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import * as z from "zod";
import { reportError } from "../../lib/error-reporting.js";
import type { NewSignal, PollResult } from "./adapter.js";
import type { CompetitorPost } from "./linkedin-engager.js";

const POST_MIN_AGE_MS = 2 * time.ONE_DAY;
const POST_MAX_AGE_MS = time.ONE_WEEK;
const MAX_POSTS_PER_POLL = 10;

const PublishedAtCursorSchema = z.iso
  .datetime()
  .transform((value) => new Date(value))
  .nullable()
  .catch(null);

interface ReadPost {
  isLast?: boolean;
  signals: NewSignal[];
}

function duePosts<Post extends CompetitorPost>(
  posts: readonly Post[],
  cursor: string | null,
): Post[] {
  const now = Date.now();
  const latest = new Date(now - POST_MIN_AGE_MS);
  const earliest = new Date(now - POST_MAX_AGE_MS);
  const lastFinished = PublishedAtCursorSchema.parse(cursor);

  return posts
    .filter(({ postedAt: { timestamp }, repostedBy }) => {
      const isRepost = repostedBy !== undefined && repostedBy !== null;
      const isNew = lastFinished === null || timestamp > lastFinished;
      return !isRepost && isNew && timestamp >= earliest && timestamp <= latest;
    })
    .toSorted(
      (left, right) => left.postedAt.timestamp.getTime() - right.postedAt.timestamp.getTime(),
    )
    .slice(0, MAX_POSTS_PER_POLL);
}

export async function readDuePosts<Post extends CompetitorPost>(
  query: Pick<SignalQuery, "cursor" | "id">,
  posts: readonly Post[],
  readEngagers: (post: Post) => Promise<ReadPost | null>,
): Promise<Pick<PollResult, "cursor" | "signals">> {
  const signals: NewSignal[] = [];
  let { cursor } = query;
  let finishedPosts = 0;

  for (const post of duePosts(posts, query.cursor)) {
    let engagers: ReadPost | null;

    try {
      engagers = await readEngagers(post);
    } catch (err) {
      if (finishedPosts === 0) {
        throw err;
      }

      reportError(err, {
        extra: { phase: "linkedin_next_post", queryId: query.id, finishedPosts },
      });
      break;
    }

    if (engagers === null) {
      break;
    }

    signals.push(...engagers.signals);
    cursor = post.postedAt.timestamp.toISOString();
    finishedPosts += 1;

    if (engagers.isLast === true) {
      break;
    }
  }

  return { cursor, signals };
}
