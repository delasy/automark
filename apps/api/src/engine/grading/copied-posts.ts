import { type LeadText, repositories, type Signal } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import { claimOnce, releaseClaim } from "../../lib/claims.js";
import { textTerms } from "../fingerprint.js";
import { reportFailure } from "../report-failure.js";
import { isPost } from "./lead-score.js";

const MIN_TERMS = 20;
const TURN_MS = time.ONE_MINUTE;
const TURN_WAIT_MS = time.ONE_SECOND;
const TURN_TRIES = TURN_MS / TURN_WAIT_MS + 1;

export function postKeyOf(post: Pick<LeadText, "kind" | "source" | "text">): string | null {
  const terms = isPost(post) ? textTerms(post.text) : [];
  return terms.length < MIN_TERMS ? null : `${post.source} ${terms.join(" ")}`;
}

function firstLineOf(text: string): string {
  const [line = ""] = text.split("\n", 1);
  return line;
}

export async function leadsByPost(
  posts: readonly Signal[],
  productId: string,
): Promise<Map<string, LeadText>> {
  const stored = await repositories.lead.listPostTexts({
    firstLines: [...new Set(posts.map(({ text }) => firstLineOf(text)))],
    productId,
  });

  return new Map(
    stored.toReversed().flatMap((lead) => {
      const key = postKeyOf(lead);
      return key === null ? [] : [[key, lead]];
    }),
  );
}

export async function inTurnOf<T>(productId: string, run: () => Promise<T>): Promise<T> {
  const key = `engine:posted-leads:${productId}`;
  const value = randomUUID();
  let isClaimed = await claimOnce(key, TURN_MS, value);

  for (let attempt = 1; attempt <= TURN_TRIES && !isClaimed; attempt += 1) {
    await setTimeout(TURN_WAIT_MS);
    isClaimed = await claimOnce(key, TURN_MS, value);
  }

  try {
    return await run();
  } finally {
    await reportFailure("posted_leads_turn", () => releaseClaim(key, value), { productId });
  }
}
