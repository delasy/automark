import {
  isAccountConfirmed,
  noneIfOptedOut,
  type OwnQuery,
  ownTreg,
  unlessRefused,
} from "../own-read.js";
import { isLinkedInPerson, removedProfilesOf } from "../person.js";
import type { OwnSpec } from "../profile/own-searches.js";
import type { PollResult } from "./adapter.js";
import { readDuePosts } from "./due-posts.js";
import {
  type LinkedInReaction,
  type OwnPost,
  ownWording,
  toEngagingSignals,
} from "./linkedin-engager.js";
import { readOwnPosts, tregEngagerReader } from "./linkedin-treg.js";

function isByAuthor({ author }: OwnPost, { actor }: LinkedInReaction): boolean {
  return actor !== null && actor.id === author.profileId;
}

export async function pollOwnPosts(
  query: OwnQuery<OwnSpec<"own_posts">>,
): Promise<Pick<PollResult, "cursor" | "signals">> {
  const { cursor, spec } = query;
  const { linkedinUrl, productId } = spec;
  const isPersonal = isLinkedInPerson(linkedinUrl);
  const isRemoved = isPersonal && (await removedProfilesOf([linkedinUrl])).has(linkedinUrl);

  if (isRemoved || !(await isAccountConfirmed(query))) {
    return { cursor, signals: [] };
  }

  const treg = ownTreg(query);
  const reader = tregEngagerReader(treg);
  const posts = await unlessRefused(async () =>
    noneIfOptedOut(async () => readOwnPosts(treg, { isPersonal, linkedinUrl })),
  );

  return readDuePosts(query, posts ?? [], async (post) =>
    unlessRefused(async () => {
      const { comments: commentCount, likes } = post.engagement;
      const hasComments = commentCount !== 0;
      const readReactions = async () =>
        likes === 0 ? [] : noneIfOptedOut(async () => reader.reactions(post));
      const comments = hasComments ? await noneIfOptedOut(async () => reader.comments(post)) : [];
      const reactions = hasComments
        ? ((await unlessRefused(readReactions)) ?? [])
        : await readReactions();
      const engagers = {
        comments,
        reactions: reactions.filter((reaction) => !isByAuthor(post, reaction)),
      };

      return {
        engagers,
        signals: toEngagingSignals(post, engagers, ownWording(post, { isPersonal, productId })),
      };
    }),
  );
}
