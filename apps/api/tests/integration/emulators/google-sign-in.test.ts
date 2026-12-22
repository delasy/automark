import { httpStatus } from "@automark/shared/constants";
import { hashPassword } from "better-auth/crypto";
import { createHash, randomUUID } from "node:crypto";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
  type MockInstance,
} from "vitest";
import * as z from "zod";
import { settleBackgroundWork } from "../../helpers/cloudflare-workers.js";
import { readJson } from "../../helpers/emulators/common.js";
import { emulators } from "../../helpers/emulators/context.js";
import { authorizeWithEmulator } from "../../helpers/emulators/oauth.js";

delete process.env.POSTHOG_KEY;

const { app } = await import("../../../src/app.js");
const { prisma } = await import("@automark/db");
const { env } = await import("../../../src/env.js");

const { google } = emulators();

const GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const CALLBACK_PATH = "/api/auth/callback/google";
const AFTER_SIGN_IN_PATH = "/dashboard";
const PASSWORD = "emulated-password-123";
const NAVIGATION_HEADERS = {
  accept: "text/html,application/xhtml+xml",
  "sec-fetch-mode": "navigate",
};

const SocialSignInSchema = z.object({ url: z.url(), redirect: z.boolean() });
const SessionSchema = z.object({
  user: z.object({ id: z.string(), email: z.string(), name: z.string() }),
});
const OAuthErrorSchema = z.object({ error: z.string() });
const googleClient = z
  .object({ GOOGLE_OAUTH_CLIENT_ID: z.string(), GOOGLE_OAUTH_CLIENT_SECRET: z.string() })
  .parse(env);

interface SignInOptions {
  requestSignUp?: boolean;
}

interface SentRequest {
  url: URL;
  form: URLSearchParams;
  response: Response | null;
}

type FetchSpy = MockInstance<typeof fetch>;

const seededEmails = [google.signInUser.email, google.unknownUser.email];

function cookieHeader(res: Response): string {
  return res.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

async function startSignIn(options: SignInOptions): Promise<Response> {
  const start = await app.request("/api/auth/sign-in/social", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ provider: "google", callbackURL: AFTER_SIGN_IN_PATH, ...options }),
  });

  expect(start.status).toBe(httpStatus.OK);
  return start;
}

async function returnFromGoogle(start: Response, email: string): Promise<Response> {
  const { url } = SocialSignInSchema.parse(await start.json());
  const redirect = await authorizeWithEmulator(url, email);

  expect(`${redirect.origin}${redirect.pathname}`).toBe(new URL(CALLBACK_PATH, env.BASE_URL).href);
  return app.request(`${redirect.pathname}${redirect.search}`, {
    headers: { ...NAVIGATION_HEADERS, cookie: cookieHeader(start) },
    redirect: "manual",
  });
}

async function signInWithGoogle(email: string, options: SignInOptions = {}): Promise<Response> {
  return returnFromGoogle(await startSignIn(options), email);
}

async function signUpWithGoogle(): Promise<Response> {
  const res = await signInWithGoogle(google.signInUser.email, { requestSignUp: true });

  expect(res.status).toBe(httpStatus.FOUND);
  return res;
}

async function readSession(cookie: string) {
  return readJson(
    await app.request("/api/auth/get-session", { headers: { cookie } }),
    SessionSchema,
    "GET /api/auth/get-session",
  );
}

async function googleAccountOf(userId: string) {
  return prisma.account.findFirst({ where: { userId, providerId: "google" } });
}

async function refreshWithSignInClient(refreshToken: string): Promise<Response> {
  return fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: googleClient.GOOGLE_OAUTH_CLIENT_ID,
      client_secret: googleClient.GOOGLE_OAUTH_CLIENT_SECRET,
    }),
  });
}

async function readUserInfo(accessToken: string): Promise<Response> {
  return fetch(`${google.url}/oauth2/v2/userinfo`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

function spyOnFetch(): FetchSpy {
  const spy = vi.spyOn(globalThis, "fetch");
  onTestFinished(() => {
    spy.mockRestore();
  });
  return spy;
}

function urlOf(input: Parameters<typeof fetch>[0]): URL {
  if (typeof input === "string" || input instanceof URL) {
    return new URL(input);
  }

  return new URL(input.url);
}

function formOf(init: RequestInit | undefined): URLSearchParams {
  const body = init?.body;

  if (typeof body === "string") {
    return new URLSearchParams(body);
  }

  return body instanceof URLSearchParams ? body : new URLSearchParams();
}

function requestsTo(spy: FetchSpy, url: string): SentRequest[] {
  return spy.mock.calls.flatMap(([input, init], index) => {
    const target = urlOf(input);

    if (`${target.origin}${target.pathname}` !== url) {
      return [];
    }

    const settled = spy.mock.settledResults[index];

    return [
      {
        url: target,
        form: formOf(init),
        response: settled?.type === "fulfilled" ? settled.value : null,
      },
    ];
  });
}

function s256(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

async function deleteSeededUsers(): Promise<void> {
  await prisma.user.deleteMany({ where: { email: { in: seededEmails } } });
}

beforeEach(deleteSeededUsers);

afterEach(async () => {
  await settleBackgroundWork();
  await deleteSeededUsers();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("Google sign-up against the google emulator (integration, emulators)", () => {
  it("starts at Google's authorize URL for the sign-in client, with PKCE S256", async () => {
    const start = await startSignIn({ requestSignUp: true });
    const authorizeUrl = new URL(SocialSignInSchema.parse(await start.json()).url);

    expect(`${authorizeUrl.origin}${authorizeUrl.pathname}`).toBe(GOOGLE_AUTHORIZE_URL);
    expect(authorizeUrl.searchParams.get("client_id")).toBe(googleClient.GOOGLE_OAUTH_CLIENT_ID);
    expect(authorizeUrl.searchParams.get("redirect_uri")).toBe(
      new URL(CALLBACK_PATH, env.BASE_URL).href,
    );
    expect(authorizeUrl.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authorizeUrl.searchParams.get("code_challenge")).toBeTruthy();
    expect(authorizeUrl.searchParams.get("state")).toBeTruthy();
  });

  it("exchanges the code with its S256 verifier at oauth2.googleapis.com/token, which reaches the emulator", async () => {
    const sent = spyOnFetch();

    await signUpWithGoogle();

    const [authorize] = requestsTo(sent, GOOGLE_AUTHORIZE_URL);
    const exchanges = requestsTo(sent, GOOGLE_TOKEN_URL);
    const [exchange] = exchanges;
    const reached = new URL(exchange?.response?.url ?? GOOGLE_TOKEN_URL);

    expect(exchanges).toHaveLength(1);
    expect(exchange?.response?.status).toBe(httpStatus.OK);
    expect(reached.origin).toBe(new URL(google.url).origin);
    expect(reached.pathname).toBe("/oauth2/token");
    expect(exchange?.form.get("grant_type")).toBe("authorization_code");
    expect(exchange?.form.get("client_id")).toBe(googleClient.GOOGLE_OAUTH_CLIENT_ID);
    expect(s256(exchange?.form.get("code_verifier") ?? "")).toBe(
      authorize?.url.searchParams.get("code_challenge"),
    );
  });

  it("creates the user from the emulator's id_token with a session get-session accepts", async () => {
    const res = await signUpWithGoogle();

    expect(res.headers.get("location")).toContain(AFTER_SIGN_IN_PATH);
    const session = await readSession(cookieHeader(res));

    expect(session.user).toEqual({
      id: expect.any(String),
      email: google.signInUser.email,
      name: google.signInUser.name,
    });
    await expect(prisma.user.findUnique({ where: { id: session.user.id } })).resolves.toMatchObject(
      { email: google.signInUser.email, name: google.signInUser.name, emailVerified: true },
    );
    await expect(googleAccountOf(session.user.id)).resolves.toMatchObject({
      accessToken: expect.any(String),
      refreshToken: expect.any(String),
    });
  });
});

describe("Google sign-in against the google emulator (integration, emulators)", () => {
  it("signs the same Google user in again as the same user, with no duplicate", async () => {
    const first = await readSession(cookieHeader(await signUpWithGoogle()));

    const again = await signInWithGoogle(google.signInUser.email);

    expect(again.status).toBe(httpStatus.FOUND);
    await expect(readSession(cookieHeader(again))).resolves.toMatchObject({
      user: { id: first.user.id },
    });
    await expect(prisma.user.count({ where: { email: google.signInUser.email } })).resolves.toBe(1);
    await expect(
      prisma.account.count({ where: { userId: first.user.id, providerId: "google" } }),
    ).resolves.toBe(1);
  });

  it("refuses an unknown Google user without requestSignUp and creates no user", async () => {
    const res = await signInWithGoogle(google.unknownUser.email);

    expect(res.status).toBe(httpStatus.FOUND);
    expect(new URL(res.headers.get("location") ?? "", env.BASE_URL).searchParams.get("error")).toBe(
      "signup_disabled",
    );
    expect(res.headers.getSetCookie().some((cookie) => cookie.includes("session_token="))).toBe(
      false,
    );
    await expect(prisma.user.count({ where: { email: google.unknownUser.email } })).resolves.toBe(
      0,
    );
  });
});

describe("Google disconnect against the google emulator (integration, emulators)", () => {
  async function signedInWithPassword() {
    const res = await signUpWithGoogle();
    const cookie = cookieHeader(res);
    const { user } = await readSession(cookie);

    await prisma.account.create({
      data: {
        id: randomUUID(),
        accountId: user.id,
        providerId: "credential",
        userId: user.id,
        password: await hashPassword(PASSWORD),
      },
    });

    const account = await googleAccountOf(user.id);

    return {
      cookie,
      userId: user.id,
      accessToken: account?.accessToken ?? "",
      refreshToken: account?.refreshToken ?? "",
    };
  }

  async function disconnectGoogle(cookie: string): Promise<Response> {
    return app.request("/api/account/google/disconnect", {
      method: "POST",
      headers: { cookie },
    });
  }

  it("unlinks the Google account and keeps the password", async () => {
    const signedIn = await signedInWithPassword();

    const res = await disconnectGoogle(signedIn.cookie);

    expect(res.status).toBe(httpStatus.OK);
    await expect(res.json()).resolves.toEqual({ success: true });
    await expect(googleAccountOf(signedIn.userId)).resolves.toBeNull();
    await expect(
      prisma.account.count({ where: { userId: signedIn.userId, providerId: "credential" } }),
    ).resolves.toBe(1);
  });

  it("revokes the grant at the emulator, which then refuses its refresh and access tokens", async () => {
    const signedIn = await signedInWithPassword();
    await expect(readUserInfo(signedIn.accessToken)).resolves.toHaveProperty(
      "status",
      httpStatus.OK,
    );

    await disconnectGoogle(signedIn.cookie);

    const refreshed = await refreshWithSignInClient(signedIn.refreshToken);
    expect(refreshed.status).toBe(httpStatus.BAD_REQUEST);
    expect(OAuthErrorSchema.parse(await refreshed.json())).toEqual({ error: "invalid_grant" });
    await expect(readUserInfo(signedIn.accessToken)).resolves.toHaveProperty(
      "status",
      httpStatus.UNAUTHORIZED,
    );
  });
});
