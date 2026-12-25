import { time } from "@huglead/shared/constants";
import { claimOnce, releaseClaim } from "../../lib/claims.js";
import { enqueue } from "../enqueue.js";
import type { EngineMessage } from "../messages.js";

const CLAIM_TTL_MS = time.FIVE_MINUTES;
export const CLAIMED_DELAY_SECONDS = time.ONE_MINUTE / time.ONE_SECOND;

export async function runClaimed(
  claimKey: string,
  message: EngineMessage,
  run: () => Promise<void>,
): Promise<void> {
  if (!(await claimOnce(claimKey, CLAIM_TTL_MS))) {
    await enqueue(message, { delaySeconds: CLAIMED_DELAY_SECONDS });
    return;
  }

  try {
    await run();
  } finally {
    await releaseClaim(claimKey);
  }
}
