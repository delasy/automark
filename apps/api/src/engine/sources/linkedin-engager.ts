import type { SignalKind } from "@huglead/db";
import * as z from "zod";
import { linkedInMemberUrl } from "../person.js";
import { cleanUntrustedText } from "../untrusted-text.js";
import { OptionalTextSchema } from "../vendors/vendor-answer.js";
import type { NewSignal } from "./adapter.js";
import { describeEngagement, ownExternalId } from "./engagement.js";
import { LinkedInPostSchema, TimestampSchema } from "./linkedin-post.js";

const POST_QUOTE_LENGTH = 500;

const OptionalCountSchema = z.number().nullable().catch(null);

export const CompetitorPostSchema = LinkedInPostSchema.extend({
  content: z.string().catch(""),
  engagement: z
    .object({ comments: OptionalCountSchema, likes: OptionalCountSchema })
    .catch({ comments: null, likes: null }),
  repostedBy: z.unknown().optional(),
});

const PageActorSchema = z
  .union([
    z.object({ author: z.literal(true) }),
    z.object({ linkedinUrl: z.string().includes("/company/") }),
  ])
  .transform(() => null);

const PersonSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1),
  linkedinUrl: z.httpUrl(),
  position: OptionalTextSchema,
});

const ActorSchema = z.union([PageActorSchema, PersonSchema]).catch(null);

export const LinkedInCommentSchema = z.object({
  id: z.string().min(1),
  linkedinUrl: z.httpUrl(),
  commentary: z.string(),
  createdAtTimestamp: TimestampSchema,
  actor: ActorSchema,
});

export const LinkedInReactionSchema = z.object({
  reactionType: z.string().min(1),
  actor: ActorSchema,
});

export const OwnPostSchema = CompetitorPostSchema.extend({
  author: LinkedInPostSchema.shape.author.extend({ profileId: OptionalTextSchema }),
});

export type OwnPost = z.infer<typeof OwnPostSchema>;
export type CompetitorPost = z.infer<typeof CompetitorPostSchema>;
export type LinkedInComment = z.infer<typeof LinkedInCommentSchema>;
export type LinkedInReaction = z.infer<typeof LinkedInReactionSchema>;

export interface EngagerReader {
  posts(linkedinUrl: string): Promise<CompetitorPost[]>;
  comments(post: CompetitorPost): Promise<LinkedInComment[]>;
  reactions(post: CompetitorPost): Promise<LinkedInReaction[]>;
}

export interface PostEngagers {
  comments: readonly LinkedInComment[];
  reactions: readonly LinkedInReaction[];
}

interface PostWording {
  comment: (commentary: string) => string;
  externalId: (id: string) => string;
  kind: SignalKind;
  reaction: (reactionType: string) => string;
}

type Person = z.infer<typeof PersonSchema>;
type Engagement = Pick<
  NewSignal,
  "externalId" | "kind" | "parentUrl" | "postedAt" | "text" | "url"
>;

function engagingSignal(
  { id, linkedinUrl, name, position }: Person,
  engagement: Engagement,
): NewSignal {
  return {
    ...engagement,
    authorName: name,
    authorHandle: null,
    authorProfileUrl: linkedinUrl,
    authorMemberUrl: linkedInMemberUrl(id),
    authorHeadline: position,
    companyName: null,
    companyDomain: null,
  };
}

export function competitorWording({ author, content }: CompetitorPost): PostWording {
  const quote = `a post by ${author.name}: ${cleanUntrustedText(content, POST_QUOTE_LENGTH)}`;

  return {
    comment: (commentary) => `${commentary}\n\nOn ${quote}`,
    externalId: (id) => id,
    kind: "engaging",
    reaction: (reactionType) => `Reacted (${reactionType}) to ${quote}`,
  };
}

export function ownWording(
  { content }: OwnPost,
  { isPersonal, productId }: { isPersonal: boolean; productId: string },
): PostWording {
  const name = isPersonal ? "your LinkedIn post" : "your company's LinkedIn post";
  const post = cleanUntrustedText(content, POST_QUOTE_LENGTH);

  return {
    comment: (words) => describeEngagement({ did: `Commented on ${name}`, post, words }),
    externalId: (id) => ownExternalId(id, productId),
    kind: "engaging_own",
    reaction: () => describeEngagement({ did: `Reacted to ${name}`, post }),
  };
}

export function toEngagingSignals(
  { id, linkedinUrl, postedAt }: CompetitorPost,
  { comments, reactions }: PostEngagers,
  wording: PostWording,
): NewSignal[] {
  const { kind } = wording;
  const signals = new Map<string, NewSignal>();
  const oldestFirst = comments.toSorted(
    (left, right) => left.createdAtTimestamp.getTime() - right.createdAtTimestamp.getTime(),
  );

  for (const { actor, commentary, createdAtTimestamp, ...comment } of oldestFirst) {
    if (actor !== null && !signals.has(actor.id)) {
      const signal = engagingSignal(actor, {
        externalId: wording.externalId(`comment:${comment.id}`),
        kind,
        url: comment.linkedinUrl,
        text: wording.comment(commentary),
        parentUrl: linkedinUrl,
        postedAt: createdAtTimestamp,
      });
      signals.set(actor.id, signal);
    }
  }

  for (const { actor, reactionType } of reactions) {
    if (actor !== null && !signals.has(actor.id)) {
      const signal = engagingSignal(actor, {
        externalId: wording.externalId(`reaction:${id}:${actor.id}`),
        kind,
        url: linkedinUrl,
        text: wording.reaction(reactionType),
        parentUrl: linkedinUrl,
        postedAt: postedAt.timestamp,
      });
      signals.set(actor.id, signal);
    }
  }

  return [...signals.values()];
}
