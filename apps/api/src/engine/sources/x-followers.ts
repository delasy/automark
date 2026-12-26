import type { SignalQuery } from "@huglead/db";
import * as z from "zod";
import { JsonTextSchema } from "../../lib/json-text.js";
import { hasWords } from "../fingerprint.js";
import { isMissingKey, reportMissingKey } from "../missing-key.js";
import { isAccountConfirmed, type OwnQuery, ownTreg, unlessRefused } from "../own-read.js";
import type { OwnSpec } from "../profile/own-searches.js";
import { usageRecorder } from "../usage.js";
import { type TregCaller, tregClient } from "../vendors/treg.js";
import { usableItems } from "../vendors/vendor-answer.js";
import type { NewSignal, PollResult } from "./adapter.js";
import { ownExternalId } from "./engagement.js";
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

interface FollowersRead {
  cursor: string | null;
  queryId: string;
  toSignal: (follower: Follower, readAt: Date) => NewSignal;
  treg: TregCaller;
  xHandle: string;
}

type FollowersPoll = Pick<PollResult, "cursor" | "signals">;

async function readNewestFollowers(treg: TregCaller, xHandle: string): Promise<Follower[]> {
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

function followSignal(
  { description, name, userName }: Follower,
  xHandle: string,
  follow: Pick<NewSignal, "externalId" | "kind" | "postedAt" | "text">,
): NewSignal {
  const profileUrl = `https://x.com/${userName}`;

  return {
    ...follow,
    url: profileUrl,
    authorName: name,
    authorHandle: userName,
    authorProfileUrl: profileUrl,
    authorHeadline: description,
    companyName: null,
    companyDomain: null,
    parentUrl: `https://x.com/${xHandle}`,
  };
}

function skippedFor({ description, protected: isProtected }: Follower): string {
  if (isProtected) {
    return "protected";
  }

  return hasWords(description) ? "over_limit" : "empty_bio";
}

async function pollNewFollowers({
  cursor,
  queryId,
  toSignal,
  treg,
  xHandle,
}: FollowersRead): Promise<FollowersPoll> {
  const followers = await readNewestFollowers(treg, xHandle);
  const readAt = new Date();
  const remembered = RememberedIdsSchema.parse(cursor);
  const found = remembered === null ? [] : followedSince(followers, remembered);
  const kept = found
    .filter((follower) => !follower.protected && hasWords(follower.description))
    .slice(0, MAX_NEW_FOLLOWERS);
  const skipped = Map.groupBy(
    found.filter((follower) => !kept.includes(follower)),
    skippedFor,
  );

  console.log(
    JSON.stringify({
      message: "followers_read",
      queryId,
      listed: followers.length,
      isFirstRead: remembered === null,
      new: found.length,
      kept: kept.length,
      skipped: Object.fromEntries([...skipped].map(([why, { length }]) => [why, length])),
    }),
  );

  return {
    cursor: followers.length === 0 ? cursor : JSON.stringify(followers.map(({ id }) => id)),
    signals: kept.map((follower) => toSignal(follower, readAt)),
  };
}

export async function pollFollowers(
  query: SignalQuery,
  { domain, xHandle }: FollowersSpec,
): Promise<FollowersPoll> {
  return pollNewFollowers({
    cursor: query.cursor,
    queryId: query.id,
    toSignal: (follower, readAt) =>
      followSignal(follower, xHandle, {
        externalId: `follow:${xHandle}:${follower.id}:${domain}`,
        kind: "engaging",
        text: `Started following @${xHandle} (${domain}) on X`,
        postedAt: readAt,
      }),
    treg: tregClient(query, usageRecorder({ queryId: query.id })),
    xHandle,
  });
}

export async function pollOwnFollowers(
  query: OwnQuery<OwnSpec<"own_followers">>,
): Promise<FollowersPoll> {
  const { cursor, spec } = query;
  const { productId, xHandle } = spec;

  if (!(await isAccountConfirmed(query))) {
    return { cursor, signals: [] };
  }

  const found = await unlessRefused(async () =>
    pollNewFollowers({
      cursor,
      queryId: query.id,
      toSignal: (follower, readAt) =>
        followSignal(follower, xHandle, {
          externalId: ownExternalId(`follow:${xHandle}:${follower.id}`, productId),
          kind: "engaging_own",
          text: `Started following @${xHandle} on X`,
          postedAt: readAt,
        }),
      treg: ownTreg(query),
      xHandle,
    }),
  );

  return found ?? { cursor, signals: [] };
}
