import type { Product } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { claimPlaces } from "../../lib/claim-places.js";
import { claimOnce, readClaim, releaseClaim } from "../../lib/claims.js";
import { engineConstants } from "../constants.js";
import type { EngineMessageOf } from "../messages.js";

type ReplanMessage = EngineMessageOf<"searches.replan">;

const { dailyPlaces, missedForMs, sessionMs } = engineConstants.searchReplans;

function sessionKey(productId: string): string {
  return `engine:replan-session:${productId}`;
}

function owedCustomerKey(productId: string): string {
  return `engine:owed-customer:${productId}`;
}

function replannedKey({ id, updatedAt }: Product): string {
  return `engine:replanned:${id}:${updatedAt.toISOString()}`;
}

export async function startReplanSession({
  changedAt,
  productId,
}: ReplanMessage): Promise<boolean> {
  return claimOnce(sessionKey(productId), sessionMs, changedAt);
}

export async function endReplanSession(productId: string, startedBy?: string): Promise<void> {
  await releaseClaim(sessionKey(productId), startedBy);
}

export async function oweCustomer(productId: string, since: string): Promise<void> {
  const key = owedCustomerKey(productId);
  await releaseClaim(key);
  await claimOnce(key, missedForMs, since);
}

export async function customerOwedSince(productId: string): Promise<string | null> {
  return readClaim(owedCustomerKey(productId));
}

export async function settleCustomer(productId: string, owedSince?: string): Promise<void> {
  await releaseClaim(owedCustomerKey(productId), owedSince);
}

export async function takeReplanPlace({ changedAt, productId }: ReplanMessage): Promise<boolean> {
  const places = await claimPlaces([{ ...dailyPlaces, key: `engine:replan:${productId}` }], {
    id: changedAt,
    reuseAfterMs: 0,
  });

  return places !== null;
}

export async function isReplanned(product: Product): Promise<boolean> {
  return (await readClaim(replannedKey(product))) !== null;
}

export async function markReplanned(product: Product): Promise<void> {
  await claimOnce(replannedKey(product), time.ONE_DAY);
}
