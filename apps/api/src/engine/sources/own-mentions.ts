import { engineConstants } from "../constants.js";
import { isAccountConfirmed, ownRead, unlessRefused, type OwnQuery } from "../own-read.js";
import type { OwnSpec } from "../profile/own-searches.js";
import type { NewSignal, PollResult } from "./adapter.js";
import { describeEngagement, ownExternalId } from "./engagement.js";
import { isNewerPost, OptionalPostIdSchema, toXSignal, type XPost } from "./x-post.js";
import { searchSocialData } from "./x-socialdata.js";

type MentionsQuery = OwnQuery<OwnSpec<"own_mentions">>;

function mentionSignals(post: XPost, { productId, xHandle }: MentionsQuery["spec"]): NewSignal[] {
  const isReply = post.parentHandle?.toLowerCase() === xHandle;

  if (!isReply && !new RegExp(`@${xHandle}(?!\\w)`, "i").test(post.text)) {
    return [];
  }

  const action = isReply ? "reply" : "mention";
  const did = isReply ? `Replied to @${xHandle} on X` : `Mentioned @${xHandle} on X`;

  return [
    {
      ...toXSignal(post, "engaging_own"),
      externalId: ownExternalId(`${action}:${xHandle}:${post.id}`, productId),
      text: describeEngagement({ did, words: post.text }),
    },
  ];
}

export async function pollOwnMentions(
  query: MentionsQuery,
  since: Date,
): Promise<Pick<PollResult, "cursor" | "signals">> {
  const { cursor, spec } = query;

  if (!(await isAccountConfirmed(query))) {
    return { cursor, signals: [] };
  }

  const { xHandle } = spec;
  const newestId = OptionalPostIdSchema.parse(cursor);
  const firstLook = new Date(Date.now() - engineConstants.firstLookBackMs.x);
  const search = {
    newestId,
    since: newestId === null ? firstLook : since,
    words: `(@${xHandle} OR to:${xHandle}) -from:${xHandle}`,
  };
  const page = await unlessRefused(async () =>
    ownRead(
      query,
      {
        maxCostMicros: engineConstants.ownAccounts.mentionsMaxCostMicros,
        provider: "socialdata",
        secret: "SOCIALDATA_API_KEY",
      },
      async (recordUsage) => searchSocialData(search, null, recordUsage),
    ),
  );
  const posts = (page?.posts ?? []).filter(({ id }) => isNewerPost(id, newestId));

  return {
    cursor: posts.reduce((newest, { id }) => (isNewerPost(id, newest) ? id : newest), newestId),
    signals: posts.flatMap((post) => mentionSignals(post, spec)),
  };
}
