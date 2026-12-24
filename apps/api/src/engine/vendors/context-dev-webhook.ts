import { isTokenFor, signedUrl } from "../../lib/signed-url.js";

function signedSubject(queryId: string): string {
  return `context_dev:${queryId}`;
}

export function contextDevWebhookUrl(queryId: string): string | null {
  const url = signedUrl(
    `/api/webhooks/context-dev/${encodeURIComponent(queryId)}`,
    signedSubject(queryId),
  );

  return url?.protocol === "https:" ? url.href : null;
}

export function isContextDevToken(queryId: string, token: string | undefined): boolean {
  return isTokenFor(signedSubject(queryId), token);
}
