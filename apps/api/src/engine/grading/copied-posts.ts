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
const TURN_TRIES = 20;
const TURN_WAIT_MS = 500;

function textKeyOf({ source, text }: Pick<LeadText, "source" | "text">): string | null {
  const terms = textTerms(text);
  return terms.length < MIN_TERMS ? null : `${source} ${terms.join(" ")}`;
}

function firstLineOf(text: string): string {
  const [line = ""] = text.split("\n", 1);
  return line;
}

export function postKeyOf(signal: Signal): string | null {
  return isPost(signal) ? textKeyOf(signal) : null;
}

export async function leadsByPost(
  posts: readonly Signal[],
  productId: string,
): Promise<Map<string, LeadText>> {
  const stored = await repositories.lead.listTopTexts({
    firstLines: [...new Set(posts.map(({ text }) => firstLineOf(text)))],
    productId,
  });

  return new Map(
    stored.toReversed().flatMap((lead) => {
      const key = textKeyOf(lead);
      return key === null ? [] : [[key, lead]];
    }),
  );
}

export async function inTurnOf<T>(productId: string, run: () => Promise<T>): Promise<T> {
  const key = `engine:posted-leads:${productId}`;
  const value = randomUUID();
  let isClaimed = await claimOnce(key, TURN_MS, value);

  for (let attempt = 1; attempt < TURN_TRIES && !isClaimed; attempt += 1) {
    await setTimeout(TURN_WAIT_MS);
    isClaimed = await claimOnce(key, TURN_MS, value);
  }

  try {
    return await run();
  } finally {
    await reportFailure("posted_leads_turn", () => releaseClaim(key, value), { productId });
  }
}
