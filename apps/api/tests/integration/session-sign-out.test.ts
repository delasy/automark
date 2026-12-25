import { errors, httpStatus } from "@huglead/shared/constants";
import { ErrorResponseSchema } from "@huglead/shared/dtos";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { settleBackgroundWork } from "../helpers/cloudflare-workers.js";

const { app } = await import("../../src/app.js");
const { prisma } = await import("@huglead/db");
const { env } = await import("../../src/env.js");

const EMAIL = `session-sign-out-${randomUUID()}@example.com`;
const PASSWORD = "Session-sign-out-1!";
const SESSION_CACHE_COOKIE = /session_data(?:\.\d+)?$/u;
const MAX_AGE_ATTRIBUTE = "max-age=";
const [webOrigin = env.APP_URL] = env.CORS_ORIGIN;

type CookieJar = Map<string, string>;

function isExpiring(attributes: readonly string[]): boolean {
  return attributes.some((attribute) => {
    const normalized = attribute.trim().toLowerCase();

    return (
      normalized.startsWith(MAX_AGE_ATTRIBUTE) &&
      Number(normalized.slice(MAX_AGE_ATTRIBUTE.length)) <= 0
    );
  });
}

function storeCookies(jar: CookieJar, res: Response): void {
  for (const entry of res.headers.getSetCookie()) {
    const [pair = "", ...attributes] = entry.split(";");
    const separator = pair.indexOf("=");
    const name = pair.slice(0, separator).trim();
    const value = pair.slice(separator + 1).trim();

    if (value === "" || isExpiring(attributes)) {
      jar.delete(name);
    } else {
      jar.set(name, value);
    }
  }
}

function requestHeaders(jar: CookieJar): Headers {
  const headers = new Headers({ "content-type": "application/json", Origin: webOrigin });

  if (jar.size > 0) {
    headers.set("cookie", [...jar].map(([name, value]) => `${name}=${value}`).join("; "));
  }

  return headers;
}

async function send(
  jar: CookieJar,
  method: string,
  path: string,
  body?: unknown,
): Promise<Response> {
  const res = await app.request(path, {
    method,
    headers: requestHeaders(jar),
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  storeCookies(jar, res);
  return res;
}

afterAll(async () => {
  await settleBackgroundWork();
  await prisma.user.deleteMany({ where: { email: EMAIL } });
  await prisma.$disconnect();
});

describe("a device that signs out after caching its session (integration)", () => {
  it("is refused by GET /api/organizations with 401 once its own sign-out lands", async () => {
    const signedUp = await send(new Map(), "POST", "/api/auth/sign-up/email", {
      email: EMAIL,
      name: "Session Sign Out",
      password: PASSWORD,
    });
    expect(signedUp.status).toBe(httpStatus.OK);

    const device: CookieJar = new Map();
    const signedIn = await send(device, "POST", "/api/auth/sign-in/email", {
      email: EMAIL,
      password: PASSWORD,
    });
    expect(signedIn.status).toBe(httpStatus.OK);

    expect((await send(device, "GET", "/api/auth/get-session")).status).toBe(httpStatus.OK);
    expect(
      [...device.keys()].some((name) => SESSION_CACHE_COOKIE.test(name)),
      "the device should hold a cached copy of its session",
    ).toBe(true);
    expect((await send(device, "GET", "/api/organizations")).status).toBe(httpStatus.OK);

    expect((await send(device, "POST", "/api/auth/sign-out", {})).status).toBe(httpStatus.OK);

    const refused = await send(device, "GET", "/api/organizations");

    expect(refused.status).toBe(httpStatus.UNAUTHORIZED);
    expect(ErrorResponseSchema.parse(await refused.json()).message).toBe(errors.UNAUTHORIZED);
  });
});
