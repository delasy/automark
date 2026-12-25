import * as z from "zod";
import type { TregCaller, TregRequest } from "../vendors/treg.js";
import { usableItems } from "../vendors/vendor-answer.js";
import {
  CompetitorPostSchema,
  type EngagerReader,
  LinkedInCommentSchema,
  LinkedInReactionSchema,
  type OwnPost,
  OwnPostSchema,
} from "./linkedin-engager.js";
import { type LinkedInPost, LinkedInPostSchema, type LinkedInSearch } from "./linkedin-post.js";

const MAX_COST_USD = 0.005;
const FIRST_PAGE = 1;

export const POST_SEARCH_ENDPOINT = "harvestapi.linkedin.post.search";

interface FirstPage<T> extends Pick<TregRequest<T>, "endpoint" | "item" | "params"> {
  itemSchema: z.ZodType<T>;
}

async function readFirstPage<T>(
  treg: TregCaller,
  { endpoint, item, itemSchema, params }: FirstPage<T>,
): Promise<T[]> {
  const items = await treg.request({
    endpoint,
    method: "GET",
    params: { ...params, page: FIRST_PAGE },
    maxCostUsd: MAX_COST_USD,
    item,
    schema: z.object({ elements: usableItems(itemSchema) }).transform(({ elements }) => elements),
  });

  return items ?? [];
}

export async function searchLinkedInThroughTreg(
  { postedLimit, sortBy, words }: LinkedInSearch,
  treg: TregCaller,
): Promise<LinkedInPost[]> {
  return readFirstPage(treg, {
    endpoint: POST_SEARCH_ENDPOINT,
    item: FIRST_PAGE,
    itemSchema: LinkedInPostSchema,
    params: { search: words, sortBy, postedLimit },
  });
}

export function tregEngagerReader(treg: TregCaller): EngagerReader {
  return {
    posts: async (linkedinUrl) =>
      readFirstPage(treg, {
        endpoint: "harvestapi.linkedin.company.posts",
        item: FIRST_PAGE,
        itemSchema: CompetitorPostSchema,
        params: { company: linkedinUrl },
      }),
    comments: async ({ id, linkedinUrl }) =>
      readFirstPage(treg, {
        endpoint: "harvestapi.linkedin.post.comments",
        item: id,
        itemSchema: LinkedInCommentSchema,
        params: { post: linkedinUrl, sortBy: "date" },
      }),
    reactions: async ({ id, linkedinUrl }) =>
      readFirstPage(treg, {
        endpoint: "harvestapi.linkedin.post.reactions",
        item: id,
        itemSchema: LinkedInReactionSchema,
        params: { post: linkedinUrl },
      }),
  };
}

export async function readOwnPosts(
  treg: TregCaller,
  { isPersonal, linkedinUrl }: { isPersonal: boolean; linkedinUrl: string },
): Promise<OwnPost[]> {
  return readFirstPage(treg, {
    endpoint: isPersonal ? "harvestapi.linkedin.user.posts" : "harvestapi.linkedin.company.posts",
    item: FIRST_PAGE,
    itemSchema: OwnPostSchema,
    params: isPersonal ? { profile: linkedinUrl } : { company: linkedinUrl },
  });
}
