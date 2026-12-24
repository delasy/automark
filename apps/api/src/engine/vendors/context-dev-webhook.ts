import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../../env.js";

function webhookToken(queryId: string): string | null {
  return env.WEBHOOK_SECRET === undefined
    ? null
    : createHmac("sha256", env.WEBHOOK_SECRET).update(`context_dev:${queryId}`).digest("hex");
}

export function contextDevWebhookUrl(queryId: string): string | null {
  const url = new URL(`/api/webhooks/context-dev/${encodeURIComponent(queryId)}`, env.BASE_URL);
  const token = webhookToken(queryId);

  if (url.protocol !== "https:" || token === null) {
    return null;
  }

  url.searchParams.set("token", token);
  return url.href;
}

export function isContextDevToken(queryId: string, token: string | undefined): boolean {
  const expected = webhookToken(queryId);

  if (expected === null || token === undefined) {
    return false;
  }

  const expectedBytes = Buffer.from(expected);
  const bytes = Buffer.from(token);

  return bytes.length === expectedBytes.length && timingSafeEqual(bytes, expectedBytes);
}
