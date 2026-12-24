import type { SignalQuery } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import * as z from "zod";
import { reportError } from "../../lib/error-reporting.js";
import { engineConstants } from "../constants.js";
import { usageRecorder } from "../usage.js";
import { tregClient } from "../vendors/treg.js";
import type { NewSignal, PollResult, SignalSourceAdapter } from "./adapter.js";
import { apifyEngagerReader, searchLinkedInThroughApify } from "./linkedin-apify.js";
import { type CompetitorPost, type EngagerReader, toEngagingSignals } from "./linkedin-engager.js";
import { type LinkedInSearch, toLinkedInSignal } from "./linkedin-post.js";
import {
  POST_SEARCH_ENDPOINT,
  searchLinkedInThroughTreg,
  tregEngagerReader,
} from "./linkedin-treg.js";
import { searchWords } from "./phrase-check.js";
import { matchesPhrase } from "./phrase-match.js";
import { type SourceProviders, switchProviders } from "./provider-switch.js";

const MAX_QUEUE_DELAY_MS = time.ONE_HOUR;
const DAILY_RUN_MAX_AGE_MS = time.ONE_DAY + engineConstants.pollOverlapMs + MAX_QUEUE_DELAY_MS;
const POST_MIN_AGE_MS = 2 * time.ONE_DAY;
const POST_MAX_AGE_MS = time.ONE_WEEK;
const MAX_POSTS_PER_POLL = 10;
const MAX_BACKUP_POSTS_PER_POLL = 3;

const PublishedAtCursorSchema = z.iso
  .datetime()
  .transform((value) => new Date(value))
  .nullable()
  .catch(null);

const ALREADY_RECORDED = {
  provider: "treg",
  operation: POST_SEARCH_ENDPOINT,
  units: 0,
  costMicros: 0,
} as const;

interface EngagerReaders {
  primary: EngagerReader;
  backup: EngagerReader;
}

interface ReadPost {
  signals: NewSignal[];
  usedBackup: boolean;
}

type CompetitorPoll = Pick<PollResult, "cursor" | "signals">;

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
    ...(isDailyRun
      ? { sortBy: "date", postedLimit: "24h" }
      : { sortBy: "relevance", postedLimit: "month" }),
  };
  const posts = await switchProviders(providers, {
    primary: async () => searchLinkedInThroughTreg(search, tregClient(query, recordUsage)),
    backup: async () => searchLinkedInThroughApify(search, recordUsage),
    empty: [],
  });

  return posts
    .filter(({ content }) => matchesPhrase(phrase, content))
    .map((post) => toLinkedInSignal(post, query.kind));
}

function duePosts(posts: readonly CompetitorPost[], cursor: string | null): CompetitorPost[] {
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

async function readEngagers(
  post: CompetitorPost,
  { backup, primary }: EngagerReaders,
): Promise<ReadPost> {
  const { comments, likes } = post.engagement;
  let usedBackup = false;

  const ask = async <T>(read: (reader: EngagerReader) => Promise<T[]>): Promise<T[]> =>
    switchProviders(providers, {
      primary: async () => read(primary),
      backup: async () => {
        usedBackup = true;
        return read(backup);
      },
      empty: [],
    });

  const engagers = {
    comments: comments === 0 ? [] : await ask(async (reader) => reader.comments(post)),
    reactions: likes === 0 ? [] : await ask(async (reader) => reader.reactions(post)),
  };

  return { signals: toEngagingSignals(post, engagers), usedBackup };
}

async function pollCompetitor(query: SignalQuery, linkedinUrl: string): Promise<CompetitorPoll> {
  const recordUsage = usageRecorder({ queryId: query.id });
  const readers: EngagerReaders = {
    primary: tregEngagerReader(tregClient(query, recordUsage)),
    backup: apifyEngagerReader(recordUsage),
  };
  const posts = await switchProviders(providers, {
    primary: async () => readers.primary.posts(linkedinUrl),
    backup: async () => readers.backup.posts(linkedinUrl),
    empty: [],
    linkedinUrl,
  });
  const signals: NewSignal[] = [];
  let { cursor } = query;
  let finishedPosts = 0;
  let backupPosts = 0;

  for (const post of duePosts(posts, query.cursor)) {
    let engagers: ReadPost;

    try {
      engagers = await readEngagers(post, readers);
    } catch (err) {
      if (finishedPosts === 0) {
        throw err;
      }

      reportError(err, {
        extra: { phase: "linkedin_next_post", queryId: query.id, finishedPosts },
      });
      break;
    }

    signals.push(...engagers.signals);
    cursor = post.postedAt.timestamp.toISOString();
    finishedPosts += 1;
    backupPosts += engagers.usedBackup ? 1 : 0;

    if (backupPosts === MAX_BACKUP_POSTS_PER_POLL) {
      break;
    }
  }

  return { cursor, signals };
}

export const adapter: SignalSourceAdapter = {
  source: "linkedin",
  poll: async (query, since) => {
    const { cursor, spec } = query;
    const result =
      spec.type === "competitor"
        ? await pollCompetitor(query, spec.linkedinUrl)
        : { cursor, signals: await pollPhrase(query, spec.phrase, since) };

    return { ...result, usage: ALREADY_RECORDED };
  },
};
