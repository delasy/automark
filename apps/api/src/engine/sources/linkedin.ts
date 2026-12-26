import type { SignalQuery } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { reportMessage } from "../../lib/error-reporting.js";
import { usageRecorder } from "../usage.js";
import { type TregClient, tregClient } from "../vendors/treg.js";
import type { NewSignal, PollResult, SignalSourceAdapter } from "./adapter.js";
import { readDuePosts, type ReadPost } from "./due-posts.js";
import { apifyEngagerReader, searchLinkedInThroughApify } from "./linkedin-apify.js";
import {
  type CompetitorPost,
  competitorWording,
  type EngagerReader,
  toEngagingSignals,
} from "./linkedin-engager.js";
import { pollJobs } from "./linkedin-jobs.js";
import { pollPeople } from "./linkedin-people.js";
import { type LinkedInSearch, toLinkedInSignal } from "./linkedin-post.js";
import {
  POST_SEARCH_ENDPOINT,
  searchLinkedInThroughTreg,
  tregEngagerReader,
} from "./linkedin-treg.js";
import { collectOwnPageFollowers, pollOwnPageFollowers } from "./own-page-followers.js";
import { pollOwnPosts } from "./own-posts.js";
import { searchWords } from "./phrase-check.js";
import { matchesPhrase } from "./phrase-match.js";
import { type SourceProviders, switchProviders } from "./provider-switch.js";

const MAX_BACKUP_POSTS_PER_POLL = 3;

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

interface ReadEngagers extends ReadPost {
  usedBackup: boolean;
}

type LinkedInPoll = Pick<PollResult, "collectNext" | "cursor" | "signals">;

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

async function readEngagers(
  post: CompetitorPost,
  { backup, isReplay, primary }: EngagerReaders,
): Promise<ReadEngagers> {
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

  const signals = toEngagingSignals(post, engagers, competitorWording(post));

  return { engagers, signals, usedBackup };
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
  let backupPosts = 0;

  return readDuePosts(query, posts, async (post) => {
    const { usedBackup, ...read } = await readEngagers(post, readers);
    backupPosts += usedBackup ? 1 : 0;

    return { ...read, isLast: backupPosts === MAX_BACKUP_POSTS_PER_POLL };
  });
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
    case "own_posts":
      return pollOwnPosts({ ...query, spec });
    case "own_page_followers":
      return pollOwnPageFollowers({ ...query, spec });
    case "followers":
    case "own_followers":
    case "own_mentions":
      reportMessage("LinkedIn query skipped: it asks for X", "warning", {
        extra: { queryId: id },
      });
      return { cursor, signals: [] };
  }
}

async function collectSpec(query: SignalQuery, runId: string): Promise<LinkedInPoll | null> {
  const { id: queryId, spec } = query;

  if (spec.type === "own_page_followers") {
    return collectOwnPageFollowers({ ...query, spec }, runId);
  }

  reportMessage("LinkedIn collect skipped: its search runs no job", "warning", {
    extra: { queryId },
  });
  return null;
}

export const adapter: SignalSourceAdapter = {
  source: "linkedin",
  poll: async (query, since) => ({ ...(await pollSpec(query, since)), usage: ALREADY_RECORDED }),
  collect: async (query, runId) => {
    const collected = await collectSpec(query, runId);
    return collected === null ? null : { ...collected, usage: ALREADY_RECORDED };
  },
};
