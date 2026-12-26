import { time } from "@huglead/shared/constants";
import * as z from "zod";
import type { TregClient } from "../vendors/treg.js";
import { usableItems } from "../vendors/vendor-answer.js";
import { type XPage, type XPost, xPostFields, type XSearch } from "./x-post.js";

const ENDPOINT = "anyapi.x.search.posts";
const MAX_COST_USD = 0.002;
const POSTS_PER_PAGE = 20;

const PostSchema = z
  .object({
    id: xPostFields.id,
    text: xPostFields.text,
    authorName: xPostFields.name,
    authorUsername: xPostFields.handle,
    authorBio: xPostFields.bio,
    createdUtc: z
      .number()
      .transform((seconds) => new Date(seconds * time.ONE_SECOND))
      .pipe(z.date()),
    inReplyToId: xPostFields.parentId,
  })
  .transform((post): XPost => ({
    id: post.id,
    handle: post.authorUsername,
    name: post.authorName,
    bio: post.authorBio,
    text: post.text,
    parentId: post.inReplyToId,
    parentHandle: null,
    postedAt: post.createdUtc,
  }));

const SearchAnswerSchema = z
  .object({
    output: z.union([
      z.object({ found: z.literal(false) }).transform((): XPost[] => []),
      z
        .object({ data: z.object({ items: usableItems(PostSchema) }) })
        .transform(({ data }) => data.items),
    ]),
  })
  .transform(({ output }) => output);

export async function searchXThroughTreg(
  { since, words }: XSearch,
  treg: TregClient,
): Promise<XPage> {
  const posts = await treg.request({
    endpoint: ENDPOINT,
    method: "POST",
    params: {
      query: `${words} since:${since.toISOString().slice(0, 10)}`,
      queryType: "Latest",
      limit: POSTS_PER_PAGE,
    },
    maxCostUsd: MAX_COST_USD,
    item: 1,
    schema: SearchAnswerSchema,
  });

  return { nextCursor: null, posts: posts ?? [] };
}
