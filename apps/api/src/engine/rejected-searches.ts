import { claimOnce, readClaim } from "../lib/claims.js";
import { engineConstants } from "./constants.js";

interface RejectedSearch {
  droppedAt: Date;
  productId: string;
  queryId: string;
}

function claimKeyOf({ droppedAt, productId, queryId }: RejectedSearch): string {
  return `engine:rejected-search:${productId}:${queryId}:${droppedAt.toISOString()}`;
}

export async function rememberRejected(search: RejectedSearch): Promise<void> {
  await claimOnce(claimKeyOf(search), engineConstants.rejectedSearches.undoableForMs);
}

export async function wasDroppedForRejections(search: RejectedSearch): Promise<boolean> {
  return (await readClaim(claimKeyOf(search))) !== null;
}
