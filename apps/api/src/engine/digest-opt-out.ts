import { claimOnce, readClaim, releaseClaim } from "../lib/claims.js";
import { isTokenFor, signedUrl } from "../lib/signed-url.js";
import { engineConstants } from "./constants.js";

function signedSubject(userId: string): string {
  return `digest_unsubscribe:${userId}`;
}

function optOutKey(userId: string): string {
  return `engine:digest-off:${userId}`;
}

export function digestUnsubscribeUrl(userId: string): string | null {
  const path = `/api/email/unsubscribe/${encodeURIComponent(userId)}`;
  return signedUrl(path, signedSubject(userId))?.href ?? null;
}

export function isDigestUnsubscribeToken(userId: string, token: string | undefined): boolean {
  return isTokenFor(signedSubject(userId), token);
}

export async function turnDigestOff(userId: string): Promise<void> {
  await claimOnce(optOutKey(userId), engineConstants.digestOptOutMs);
}

export async function turnDigestOn(userId: string): Promise<void> {
  await releaseClaim(optOutKey(userId));
}

export async function isDigestOff(userId: string): Promise<boolean> {
  return (await readClaim(optOutKey(userId))) !== null;
}
