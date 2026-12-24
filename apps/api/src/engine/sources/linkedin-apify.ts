import type { RecordUsage } from "../usage.js";
import { runActor } from "../vendors/apify.js";
import {
  CompetitorPostSchema,
  type EngagerReader,
  LinkedInCommentSchema,
  LinkedInReactionSchema,
} from "./linkedin-engager.js";
import { type LinkedInPost, LinkedInPostSchema, type LinkedInSearch } from "./linkedin-post.js";

const MAX_SEARCH_COST_USD = 0.06;
const MAX_SEARCH_POSTS = 25;
const MAX_PAGE_POSTS_COST_USD = 0.05;
const MAX_PAGE_POSTS = 20;
const MAX_PEOPLE_COST_USD = 0.11;
const MAX_PEOPLE = 50;

export async function searchLinkedInThroughApify(
  { postedLimit, words }: LinkedInSearch,
  recordUsage: RecordUsage,
): Promise<LinkedInPost[]> {
  return runActor(
    {
      actor: "linkedin-post-search",
      input: {
        searchQueries: [words],
        maxPosts: MAX_SEARCH_POSTS,
        postedLimit,
        sortBy: "date",
        profileScraperMode: "short",
      },
      maxCostUsd: MAX_SEARCH_COST_USD,
      itemSchema: LinkedInPostSchema,
    },
    recordUsage,
  );
}

export function apifyEngagerReader(recordUsage: RecordUsage): EngagerReader {
  return {
    posts: async (linkedinUrl) =>
      runActor(
        {
          actor: "linkedin-company-posts",
          input: {
            targetUrls: [linkedinUrl],
            maxPosts: MAX_PAGE_POSTS,
            postedLimit: "week",
            includeReposts: false,
          },
          maxCostUsd: MAX_PAGE_POSTS_COST_USD,
          itemSchema: CompetitorPostSchema,
        },
        recordUsage,
      ),
    comments: async ({ linkedinUrl }) =>
      runActor(
        {
          actor: "linkedin-post-comments",
          input: {
            posts: [linkedinUrl],
            maxItems: MAX_PEOPLE,
            scrapeReplies: false,
            profileScraperMode: "short",
          },
          maxCostUsd: MAX_PEOPLE_COST_USD,
          itemSchema: LinkedInCommentSchema,
        },
        recordUsage,
      ),
    reactions: async ({ linkedinUrl }) =>
      runActor(
        {
          actor: "linkedin-post-reactions",
          input: { posts: [linkedinUrl], maxItems: MAX_PEOPLE, profileScraperMode: "short" },
          maxCostUsd: MAX_PEOPLE_COST_USD,
          itemSchema: LinkedInReactionSchema,
        },
        recordUsage,
      ),
  };
}
