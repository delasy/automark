import type { SignalQuery } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import * as z from "zod";
import { reportError, reportMessage } from "../../lib/error-reporting.js";
import { usageRecorder } from "../usage.js";
import { type TregClient, tregClient } from "../vendors/treg.js";
import type { NewSignal, PollResult, SignalSourceAdapter } from "./adapter.js";
import { apifyEngagerReader, searchLinkedInThroughApify } from "./linkedin-apify.js";
import { type CompetitorPost, type EngagerReader, toEngagingSignals } from "./linkedin-engager.js";
import { pollJobs } from "./linkedin-jobs.js";
import { pollPeople } from "./linkedin-people.js";
import { type LinkedInSearch, toLinkedInSignal } from "./linkedin-post.js";
import {
  POST_SEARCH_ENDPOINT,
  searchLinkedInThroughTreg,
  tregEngagerReader,
} from "./linkedin-treg.js";
import { searchWords } from "./phrase-check.js";
import { matchesPhrase } from "./phrase-match.js";
import { type SourceProviders, switchProviders } from "./provider-switch.js";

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

interface EngagerReaders extends Pick<TregClient, "isReplay"> {
  primary: EngagerReader;
  backup: EngagerReader;
}

interface ReadPost {
  signals: NewSignal[];
  usedBackup: boolean;
}

type LinkedInPoll = Pick<PollResult, "cursor" | "signals">;

const providers: SourceProviders = {
  source: "linkedin",
  primary: "treg",
  backupSecret: "APIFY_TOKEN",
};

function searchWindow(since: Date): Omit<LinkedInSearch, "words"> {
  const ageMs = Date.now() - since.getTime();

  if (ageMs > time.ONE_WEEK) {
    return { sortBy: "relevance", postedLimit: "month" };
  }

  return { sortBy: "date", postedLimit: ageMs <= time.ONE_DAY ? "24h" : "week" };
}

async function pollPhrase(query: SignalQuery, phrase: string, since: Date): Promise<NewSignal[]> {
  const recordUsage = usageRecorder({ queryId: query.id });
  const treg = tregClient(query, recordUsage);
  const search: LinkedInSearch = { words: searchWords(phrase), ...searchWindow(since) };
  const posts = await switchProviders(providers, {
    primary: async () => searchLinkedInThroughTreg(search, treg),
    backup: async () => searchLinkedInThroughApify(search, recordUsage),
    empty: [],
    isReplay: treg.isReplay,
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
  { backup, isReplay, primary }: EngagerReaders,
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
      isReplay,
    });

  const engagers = {
    comments: comments === 0 ? [] : await ask(async (reader) => reader.comments(post)),
    reactions: likes === 0 ? [] : await ask(async (reader) => reader.reactions(post)),
  };

  return { signals: toEngagingSignals(post, engagers), usedBackup };
}

async function pollCompetitor(query: SignalQuery, linkedinUrl: string): Promise<LinkedInPoll> {
  const recordUsage = usageRecorder({ queryId: query.id });
  const treg = tregClient(query, recordUsage);
  const readers: EngagerReaders = {
    primary: tregEngagerReader(treg),
    backup: apifyEngagerReader(recordUsage),
    isReplay: treg.isReplay,
  };
  const posts = await switchProviders(providers, {
    primary: async () => readers.primary.posts(linkedinUrl),
    backup: async () => readers.backup.posts(linkedinUrl),
    empty: [],
    isReplay: readers.isReplay,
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

async function pollSpec(query: SignalQuery, since: Date): Promise<LinkedInPoll> {
  const { cursor, id, spec } = query;

  switch (spec.type) {
    case "competitor":
      return pollCompetitor(query, spec.linkedinUrl);
    case "phrase":
      return { cursor, signals: await pollPhrase(query, spec.phrase, since) };
    case "people":
      return pollPeople(query, spec);
    case "jobs":
      return pollJobs(query, spec);
    case "followers":
      reportMessage("LinkedIn query skipped: it asks for followers on X", "warning", {
        extra: { queryId: id },
      });
      return { cursor, signals: [] };
  }
}

export const adapter: SignalSourceAdapter = {
  source: "linkedin",
  poll: async (query, since) => ({ ...(await pollSpec(query, since)), usage: ALREADY_RECORDED }),
};
