import type { SignalQuery } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import * as z from "zod";
import { reportError } from "../../lib/error-reporting.js";
import type { NewSignal, PollResult } from "./adapter.js";
import type { CompetitorPost, PostEngagers } from "./linkedin-engager.js";

const POST_MIN_AGE_MS = 2 * time.ONE_DAY;
const POST_MAX_AGE_MS = time.ONE_WEEK;
const MAX_POSTS_PER_POLL = 10;

const PublishedAtCursorSchema = z.iso
  .datetime()
  .transform((value) => new Date(value))
  .nullable()
  .catch(null);

export interface ReadPost {
  engagers: PostEngagers;
  isLast?: boolean;
  signals: NewSignal[];
}

type PostTurn = "due" | "reposted" | "too_new" | "too_old" | "read_before";

function turnsOf<Post extends CompetitorPost>(
  posts: readonly Post[],
  cursor: string | null,
): Map<PostTurn, Post[]> {
  const now = Date.now();
  const latest = new Date(now - POST_MIN_AGE_MS);
  const earliest = new Date(now - POST_MAX_AGE_MS);
  const lastFinished = PublishedAtCursorSchema.parse(cursor);

  return Map.groupBy(posts, ({ postedAt: { timestamp }, repostedBy }) => {
    if (repostedBy !== undefined && repostedBy !== null) {
      return "reposted";
    }

    if (timestamp > latest) {
      return "too_new";
    }

    if (timestamp < earliest) {
      return "too_old";
    }

    return lastFinished !== null && timestamp <= lastFinished ? "read_before" : "due";
  });
}

function oldestFirst(left: CompetitorPost, right: CompetitorPost): number {
  return left.postedAt.timestamp.getTime() - right.postedAt.timestamp.getTime();
}

export async function readDuePosts<Post extends CompetitorPost>(
  query: Pick<SignalQuery, "cursor" | "id">,
  posts: readonly Post[],
  readEngagers: (post: Post) => Promise<ReadPost | null>,
): Promise<Pick<PollResult, "cursor" | "signals">> {
  const { due = [], ...skipped } = Object.fromEntries(turnsOf(posts, query.cursor));
  const signals: NewSignal[] = [];
  const listed = { comments: 0, reactions: 0 };
  let { cursor } = query;
  let finishedPosts = 0;

  for (const post of due.toSorted(oldestFirst).slice(0, MAX_POSTS_PER_POLL)) {
    let read: ReadPost | null;

    try {
      read = await readEngagers(post);
    } catch (err) {
      if (finishedPosts === 0) {
        throw err;
      }

      reportError(err, {
        extra: { phase: "linkedin_next_post", queryId: query.id, finishedPosts },
      });
      break;
    }

    if (read === null) {
      break;
    }

    signals.push(...read.signals);
    listed.comments += read.engagers.comments.length;
    listed.reactions += read.engagers.reactions.length;
    cursor = post.postedAt.timestamp.toISOString();
    finishedPosts += 1;

    if (read.isLast === true) {
      break;
    }
  }

  console.log(
    JSON.stringify({
      message: "posts_read",
      queryId: query.id,
      found: posts.length,
      read: finishedPosts,
      skipped: {
        ...Object.fromEntries(Object.entries(skipped).map(([why, { length }]) => [why, length])),
        left_for_next_time: due.length - finishedPosts,
      },
      ...listed,
      people: signals.length,
    }),
  );

  return { cursor, signals };
}
