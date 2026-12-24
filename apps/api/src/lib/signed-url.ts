import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../env.js";

function tokenFor(subject: string): string | null {
  return env.WEBHOOK_SECRET === undefined
    ? null
    : createHmac("sha256", env.WEBHOOK_SECRET).update(subject).digest("hex");
}

export function signedUrl(path: string, subject: string): URL | null {
  const token = tokenFor(subject);

  if (token === null) {
    return null;
  }

  const url = new URL(path, env.BASE_URL);
  url.searchParams.set("token", token);

  return url;
}

export function isTokenFor(subject: string, token: string | undefined): boolean {
  const expected = tokenFor(subject);

  if (expected === null || token === undefined) {
    return false;
  }

  const expectedBytes = Buffer.from(expected);
  const bytes = Buffer.from(token);

  return bytes.length === expectedBytes.length && timingSafeEqual(bytes, expectedBytes);
}
