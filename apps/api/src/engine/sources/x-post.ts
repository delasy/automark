import type { SignalKind } from "@huglead/db";
import * as z from "zod";
import { OptionalTextSchema } from "../vendors/vendor-answer.js";
import type { NewSignal } from "./adapter.js";

const PostIdSchema = z.string().regex(/^\d+$/);

export const OptionalPostIdSchema = PostIdSchema.nullable().catch(null);

export const xPostFields = {
  id: PostIdSchema,
  handle: z
    .string()
    .regex(/^@?\w+$/)
    .transform((handle) => handle.replace("@", "")),
  name: OptionalTextSchema,
  bio: OptionalTextSchema,
  text: z.string().trim().min(1),
  parentId: OptionalPostIdSchema,
  parentHandle: OptionalTextSchema,
};

export interface XPost {
  id: string;
  handle: string;
  name: string | null;
  bio: string | null;
  text: string;
  parentId: string | null;
  parentHandle: string | null;
  postedAt: Date;
}

export interface XPage {
  posts: XPost[];
  nextCursor: string | null;
}

export interface XSearch {
  words: string;
  since: Date;
  newestId: string | null;
}

export function isNewerPost(id: string, than: string | null): boolean {
  return than === null || BigInt(id) > BigInt(than);
}

export function toXSignal(
  { bio, handle, id, name, parentId, postedAt, text }: XPost,
  kind: SignalKind,
): NewSignal {
  const authorProfileUrl = `https://x.com/${handle}`;

  return {
    externalId: id,
    kind,
    url: `${authorProfileUrl}/status/${id}`,
    authorName: name,
    authorHandle: handle,
    authorProfileUrl,
    authorHeadline: bio,
    companyName: null,
    companyDomain: null,
    text,
    parentUrl: parentId === null ? null : `https://x.com/i/web/status/${parentId}`,
    postedAt,
  };
}
