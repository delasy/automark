import type { SignalQuery } from "@huglead/db";
import { reportError, reportMessage } from "../../lib/error-reporting.js";
import { engineConstants } from "../constants.js";
import { usageRecorder } from "../usage.js";
import { tweetSearch } from "../vendors/socialdata.js";
import { tregClient } from "../vendors/treg.js";
import type { SignalSourceAdapter } from "./adapter.js";
import { pollOwnMentions } from "./own-mentions.js";
import { searchWords } from "./phrase-check.js";
import { matchesPhrase } from "./phrase-match.js";
import { type SourceProviders, switchProviders } from "./provider-switch.js";
import { pollFollowers, pollOwnFollowers } from "./x-followers.js";
import {
  isNewerPost,
  OptionalPostIdSchema,
  toXSignal,
  type XPage,
  type XPost,
  type XSearch,
} from "./x-post.js";
import { searchSocialData } from "./x-socialdata.js";
import { searchXThroughTreg } from "./x-treg.js";

const FIRST_RUN_PAGES = 3;
const MAX_FIRST_READS = 3;
const ALREADY_RECORDED = { ...tweetSearch, units: 0, costMicros: 0 };

const providers: SourceProviders = {
  source: "x",
  primary: "socialdata",
  backupSecret: "TREG_TOKEN",
};

interface ReadPosts {
  isComplete: boolean;
  posts: XPost[];
}

async function readPosts(query: SignalQuery, search: XSearch): Promise<ReadPosts> {
  const recordUsage = usageRecorder({ queryId: query.id });
  const treg = tregClient(query, recordUsage);
  const maxPages = search.newestId === null ? FIRST_RUN_PAGES : 1;
  const posts: XPost[] = [];
  let pageCursor: string | null = null;

  for (let page = 1; page <= maxPages; page += 1) {
    let answer: XPage;

    try {
      answer = await switchProviders(providers, {
        primary: async () => searchSocialData(search, pageCursor, recordUsage),
        backup: async () => searchXThroughTreg(search, treg),
        empty: { nextCursor: null, posts: [] },
      });
    } catch (err) {
      if (page === 1) {
        throw err;
      }

      reportError(err, { extra: { phase: "x_next_page", queryId: query.id, page } });
      return { isComplete: false, posts };
    }

    posts.push(...answer.posts);
    pageCursor = answer.nextCursor;

    if (answer.posts.length === 0 || pageCursor === null) {
      break;
    }
  }

  return { isComplete: true, posts };
}

export const adapter: SignalSourceAdapter = {
  source: "x",
  poll: async (query, since) => {
    const { cursor, id, kind, runCount, spec } = query;

    if (spec.type === "followers") {
      return { ...(await pollFollowers(query, spec)), usage: ALREADY_RECORDED };
    }

    if (spec.type === "own_followers") {
      return { ...(await pollOwnFollowers({ ...query, spec })), usage: ALREADY_RECORDED };
    }

    if (spec.type === "own_mentions") {
      return { ...(await pollOwnMentions({ ...query, spec }, since)), usage: ALREADY_RECORDED };
    }

    if (spec.type !== "phrase") {
      reportMessage("X query skipped: it asks for LinkedIn", "warning", {
        extra: { queryId: id },
      });
      return { signals: [], cursor, usage: ALREADY_RECORDED };
    }

    const { phrase } = spec;
    const newestId = OptionalPostIdSchema.parse(cursor);
    const firstLook = new Date(Date.now() - engineConstants.firstLookBackMs.x);
    const { isComplete, posts } = await readPosts(query, {
      words: searchWords(phrase),
      since: newestId === null ? firstLook : since,
      newestId,
    });
    const isPartial = !isComplete && runCount + 1 < MAX_FIRST_READS;
    const newestRead = posts.reduce(
      (newest, post) => (isNewerPost(post.id, newest) ? post.id : newest),
      newestId,
    );

    return {
      signals: posts
        .filter((post) => isNewerPost(post.id, newestId) && matchesPhrase(phrase, post.text))
        .map((post) => toXSignal(post, kind)),
      cursor: isPartial ? newestId : newestRead,
      isPartial,
      usage: ALREADY_RECORDED,
    };
  },
};
