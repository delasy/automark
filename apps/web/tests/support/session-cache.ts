import { time } from "@automark/shared/constants";
import type { BrowserContext, Cookie } from "@playwright/test";
import { apiBaseUrl, expect, webOrigin } from "../fixtures";

const SESSION_CACHE_MAX_AGE_SECONDS = 60;

const SESSION_CACHE_COOKIE = /session_data(?:\.\d+)?$/u;

async function sessionCacheCookies(context: BrowserContext): Promise<Cookie[]> {
  return (await context.cookies()).filter((cookie) => SESSION_CACHE_COOKIE.test(cookie.name));
}

export async function cacheSession(context: BrowserContext): Promise<void> {
  const read = await context.request.get(`${apiBaseUrl}/api/auth/get-session`, {
    headers: { Origin: webOrigin },
  });

  expect(read.ok(), `reading the session failed: ${await read.text()}`).toBeTruthy();
  expect(await sessionCacheCookies(context)).not.toHaveLength(0);
}

export async function lapseSessionCache(context: BrowserContext): Promise<void> {
  const nowSeconds = Date.now() / time.ONE_SECOND;

  for (const cookie of await sessionCacheCookies(context)) {
    expect(cookie.expires, `${cookie.name} carries no Max-Age`).not.toBe(-1);
    expect(cookie.expires - nowSeconds).toBeLessThanOrEqual(SESSION_CACHE_MAX_AGE_SECONDS);
  }

  await context.clearCookies({ name: SESSION_CACHE_COOKIE });
}
