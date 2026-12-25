import type { SignalQuery } from "@huglead/db";
import * as z from "zod";
import { hasWords } from "../fingerprint.js";
import { isMissingKey, reportMissingKey } from "../missing-key.js";
import { usageRecorder } from "../usage.js";
import { tregClient } from "../vendors/treg.js";
import { usableItems } from "../vendors/vendor-answer.js";
import { JsonTextSchema } from "../vendors/vendor-request.js";
import type { NewSignal, PollResult } from "./adapter.js";
import { xPostFields } from "./x-post.js";

const ENDPOINT = "getxapi.x.user.followers";
const MAX_COST_USD = 0.001;
const FIRST_PAGE = 1;
const MAX_NEW_FOLLOWERS = 25;

const FollowerSchema = z.object({
  id: xPostFields.id,
  userName: xPostFields.handle,
  name: xPostFields.name,
  description: xPostFields.bio,
  protected: z.boolean().catch(true),
});

const FollowersAnswerSchema = z
  .object({ followers: usableItems(FollowerSchema) })
  .transform(({ followers }) => followers);

const RememberedIdsSchema = JsonTextSchema.pipe(z.array(xPostFields.id).min(1))
  .nullable()
  .catch(null);

type Follower = z.infer<typeof FollowerSchema>;
type FollowersSpec = Extract<SignalQuery["spec"], { type: "followers" }>;

async function readNewestFollowers(query: SignalQuery, xHandle: string): Promise<Follower[]> {
  const treg = tregClient(query, usageRecorder({ queryId: query.id }));

  try {
    const followers = await treg.request({
      endpoint: ENDPOINT,
      method: "GET",
      params: { userName: xHandle },
      maxCostUsd: MAX_COST_USD,
      item: FIRST_PAGE,
      schema: FollowersAnswerSchema,
    });

    return followers ?? [];
  } catch (err) {
    if (!isMissingKey(err)) {
      throw err;
    }

    await reportMissingKey("TREG_TOKEN");
    return [];
  }
}

function followedSince(followers: readonly Follower[], remembered: readonly string[]): Follower[] {
  const known = new Set(remembered);
  const oldestKnown = followers.findLastIndex(({ id }) => known.has(id));
  const above = oldestKnown === -1 ? followers : followers.slice(0, oldestKnown);

  return above.filter(({ id }) => !known.has(id));
}

function toFollowSignal(
  { description, id, name, userName }: Follower,
  { domain, xHandle }: FollowersSpec,
  readAt: Date,
): NewSignal {
  const profileUrl = `https://x.com/${userName}`;

  return {
    externalId: `follow:${xHandle}:${id}:${domain}`,
    kind: "engaging",
    url: profileUrl,
    authorName: name,
    authorHandle: userName,
    authorProfileUrl: profileUrl,
    authorHeadline: description,
    companyName: null,
    companyDomain: null,
    text: `Started following @${xHandle} (${domain}) on X`,
    parentUrl: `https://x.com/${xHandle}`,
    postedAt: readAt,
  };
}

export async function pollFollowers(
  query: SignalQuery,
  spec: FollowersSpec,
): Promise<Pick<PollResult, "cursor" | "signals">> {
  const { cursor } = query;
  const followers = await readNewestFollowers(query, spec.xHandle);

  if (followers.length === 0) {
    return { cursor, signals: [] };
  }

  const readAt = new Date();
  const remembered = RememberedIdsSchema.parse(cursor);
  const found = remembered === null ? [] : followedSince(followers, remembered);

  return {
    cursor: JSON.stringify(followers.map(({ id }) => id)),
    signals: found
      .filter((follower) => !follower.protected && hasWords(follower.description))
      .slice(0, MAX_NEW_FOLLOWERS)
      .map((follower) => toFollowSignal(follower, spec, readAt)),
  };
}
