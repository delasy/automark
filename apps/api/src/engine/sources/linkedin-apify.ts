import type { RecordUsage } from "../usage.js";
import { runActor } from "../vendors/apify.js";
import { type LinkedInPost, LinkedInPostSchema, type LinkedInSearch } from "./linkedin-post.js";

const MAX_COST_USD = 0.06;
const MAX_POSTS = 25;

export async function searchLinkedInThroughApify(
  { postedLimit, words }: LinkedInSearch,
  recordUsage: RecordUsage,
): Promise<LinkedInPost[]> {
  return runActor(
    {
      actor: "linkedin-post-search",
      input: {
        searchQueries: [words],
        maxPosts: MAX_POSTS,
        postedLimit,
        sortBy: "date",
        profileScraperMode: "short",
      },
      maxCostUsd: MAX_COST_USD,
      itemSchema: LinkedInPostSchema,
    },
    recordUsage,
  );
}
