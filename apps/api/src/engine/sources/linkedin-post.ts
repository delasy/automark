import type { SignalKind } from "@huglead/db";
import * as z from "zod";
import { OptionalTextSchema } from "../vendors/vendor-answer.js";
import type { NewSignal } from "./adapter.js";

export const TimestampSchema = z.number().pipe(z.coerce.date());

export const LinkedInPostSchema = z.object({
  id: z.string().min(1),
  linkedinUrl: z.httpUrl(),
  content: z.string().trim().min(1),
  author: z.object({
    type: OptionalTextSchema,
    name: z.string().trim().min(1),
    publicIdentifier: OptionalTextSchema,
    linkedinUrl: OptionalTextSchema,
    info: OptionalTextSchema,
  }),
  postedAt: z.object({ timestamp: TimestampSchema }),
});

export type LinkedInPost = z.infer<typeof LinkedInPostSchema>;

export interface LinkedInSearch {
  words: string;
  sortBy: "date" | "relevance";
  postedLimit: "24h" | "month";
}

type SignalAuthor = Pick<
  NewSignal,
  "authorHandle" | "authorHeadline" | "authorName" | "authorProfileUrl" | "companyName"
>;

function signalAuthor({
  info,
  linkedinUrl,
  name,
  publicIdentifier,
  type,
}: LinkedInPost["author"]): SignalAuthor {
  if (type === "company") {
    return {
      authorName: null,
      authorHandle: null,
      authorProfileUrl: null,
      authorHeadline: null,
      companyName: name,
    };
  }

  return {
    authorName: name,
    authorHandle: publicIdentifier,
    authorProfileUrl: linkedinUrl,
    authorHeadline: info,
    companyName: null,
  };
}

export function toLinkedInSignal(
  { author, content, id, linkedinUrl, postedAt }: LinkedInPost,
  kind: SignalKind,
): NewSignal {
  return {
    ...signalAuthor(author),
    externalId: `post:${id}`,
    kind,
    url: linkedinUrl,
    companyDomain: null,
    text: content,
    parentUrl: null,
    postedAt: postedAt.timestamp,
  };
}
