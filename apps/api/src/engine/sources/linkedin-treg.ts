import * as z from "zod";
import type { TregClient } from "../vendors/treg.js";
import { usableItems } from "../vendors/vendor-answer.js";
import { type LinkedInPost, LinkedInPostSchema, type LinkedInSearch } from "./linkedin-post.js";

const MAX_COST_USD = 0.005;
const FIRST_PAGE = 1;

const PostPageSchema = z
  .object({ elements: usableItems(LinkedInPostSchema) })
  .transform(({ elements }) => elements);

export const POST_SEARCH_ENDPOINT = "harvestapi.linkedin.post.search";

export async function searchLinkedInThroughTreg(
  { postedLimit, words }: LinkedInSearch,
  treg: TregClient,
): Promise<LinkedInPost[]> {
  const posts = await treg.request({
    endpoint: POST_SEARCH_ENDPOINT,
    method: "GET",
    params: { search: words, sortBy: "date", postedLimit, page: FIRST_PAGE },
    maxCostUsd: MAX_COST_USD,
    item: FIRST_PAGE,
    schema: PostPageSchema,
  });

  return posts ?? [];
}
