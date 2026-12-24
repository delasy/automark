import { chunkBoundParameters, type OauthConsent } from "@huglead/db";
import { httpStatus, routes, time } from "@huglead/shared/constants";
import fc from "fast-check";
import { generateKeyPairSync, sign } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import {
  answerConsent,
  API_ORIGIN,
  APP_ORIGIN,
  approvalPageClick,
  askToConnect,
  Browser,
  connectAssistant,
  ConsentDecisionSchema,
  COOKIE_DOMAIN,
  createAuthHarness,
  EMAIL_CHANGE_APPROVAL_PAGE,
  EMAIL_CHANGED_URL,
  HOSTED_AVATAR_URL_PREFIX,
  NEW_PASSWORD,
  newVerifier,
  OAUTH_ERROR_PAGE,
  PASSWORD,
  passwordResetToken,
  refreshAssistant,
  resetPassword,
  uniqueEmail,
  type Assistant,
  type AuthHarness,
  type AuthHarnessOptions,
} from "./support/auth-harness.js";
import { openScratchDatabase, type ScratchDatabase } from "./support/scratch-d1.js";

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const GOOGLE_KEY_ID = "test-google-key";
const GOOGLE_SIGNING_KEYS = generateKeyPairSync("rsa", { modulusLength: 2048 });
const TURNSTILE_SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const STALE_SESSION_EXPIRED_AT = new Date("2026-01-01T00:00:00.000Z");
const FIND_MANY_DEFAULT_LIMIT = 100;
const SESSION_COLUMNS = 8;
const STALE_SESSION_ID_SORTING_FIRST = "0000-stale";
const LONG_AGO = new Date("2026-01-01T00:00:00.000Z");

const ErrorBodySchema = z.object({ code: z.string() });
const OauthErrorSchema = z.object({ error: z.string() });

interface GoogleProfile {
  sub: string;
  email: string;
  name: string;
  picture: string;
}

interface SignedInUser {
  browser: Browser;
  email: string;
}

let database: ScratchDatabase;

beforeAll(async () => {
  database = await openScratchDatabase();
});

afterAll(async () => {
  await database.dispose();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function harness(options: AuthHarnessOptions = { e2e: true }): AuthHarness {
  return createAuthHarness(database.prisma, options);
}

async function signUp(
  browser: Browser,
  email: string,
  extra: Record<string, string> = {},
  headers: Record<string, string> = {},
): Promise<Response> {
  return browser.post(
    "/sign-up/email",
    { email, password: PASSWORD, name: "Test User", ...extra },
    headers,
  );
}

async function signedUpUser(auth: AuthHarness): Promise<string> {
  const email = uniqueEmail("user");
  const res = await signUp(new Browser(auth.auth), email);
  expect(res.status).toBe(httpStatus.OK);
  return email;
}

async function sessionCount(email: string): Promise<number> {
  return database.prisma.session.count({ where: { user: { email } } });
}

async function storedSessionIds(email: string): Promise<string[]> {
  const sessions = await database.prisma.session.findMany({
    where: { user: { email } },
    select: { id: true },
  });

  return sessions.map(({ id }) => id);
}

async function errorCode(res: Response): Promise<string> {
  return ErrorBodySchema.parse(await res.json()).code;
}

async function signIn(auth: AuthHarness, email: string, password: string): Promise<Browser> {
  const browser = new Browser(auth.auth);
  const res = await browser.post("/sign-in/email", { email, password });
  expect(res.status).toBe(httpStatus.OK);

  return browser;
}

async function openMagicLink(auth: AuthHarness, email: string): Promise<Browser> {
  const browser = new Browser(auth.auth);
  await browser.post("/sign-in/magic-link", { email });
  await browser.get(auth.outbox.magicLink.find((it) => it.to === email)?.url ?? "");
  expect(await browser.storedSessionEmail()).toBe(email);

  return browser;
}

async function expectRefreshRefused(auth: AuthHarness, assistant: Assistant): Promise<void> {
  const refreshed = await refreshAssistant(auth, assistant);

  expect(refreshed.status).toBe(httpStatus.BAD_REQUEST);
  expect(OauthErrorSchema.parse(await refreshed.json()).error).toBe("invalid_grant");
}

async function expectDisconnected(
  auth: AuthHarness,
  assistant: Assistant,
  owner: Browser,
): Promise<void> {
  await expectRefreshRefused(auth, assistant);

  const asked = await askToConnect(owner, assistant.clientId, newVerifier());

  expect(`${asked.origin}${asked.pathname}`).toBe(`${APP_ORIGIN}${routes.oauthConsent}`);
}

async function whileDisconnectFails(attempt: () => Promise<void>): Promise<void> {
  await database.prisma.$executeRaw`
    CREATE TRIGGER "refuse_disconnect" BEFORE DELETE ON "oauth_consent"
    BEGIN SELECT RAISE(ABORT, 'refused'); END
  `;

  try {
    await attempt();
  } finally {
    await database.prisma.$executeRaw`DROP TRIGGER "refuse_disconnect"`;
  }
}

async function agreedToLongAgo(auth: AuthHarness, person: Browser): Promise<OauthConsent> {
  const { clientId } = await connectAssistant(auth, person);
  await database.prisma.oauthClient.update({ where: { clientId }, data: { updatedAt: LONG_AGO } });

  return database.prisma.oauthConsent.findFirstOrThrow({ where: { clientId } });
}

async function storedConsent({ id }: OauthConsent): Promise<OauthConsent | null> {
  return database.prisma.oauthConsent.findUnique({ where: { id } });
}

async function clientUpdatedAt({ clientId }: OauthConsent): Promise<Date | null> {
  return (await database.prisma.oauthClient.findUniqueOrThrow({ where: { clientId } })).updatedAt;
}

function googleIdToken(profile: GoogleProfile): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const claims = {
    iss: "https://accounts.google.com",
    aud: "google-client-id",
    email_verified: true,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...profile,
  };

  const signingInput = `${encode({ alg: "RS256", typ: "JWT", kid: GOOGLE_KEY_ID })}.${encode(claims)}`;
  const signature = sign("sha256", Buffer.from(signingInput), GOOGLE_SIGNING_KEYS.privateKey);

  return `${signingInput}.${signature.toString("base64url")}`;
}

function googleCerts(): object {
  const jwk = GOOGLE_SIGNING_KEYS.publicKey.export({ format: "jwk" });
  return { keys: [{ ...jwk, kid: GOOGLE_KEY_ID, alg: "RS256", use: "sig" }] };
}

function stubExternalServices(google: GoogleProfile | null, turnstileSuccess = true): void {
  const realFetch = globalThis.fetch;

  vi.stubGlobal("fetch", async (input: Request | string | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : input.toString();

    if (google !== null && url.startsWith(GOOGLE_TOKEN_URL)) {
      return Response.json({
        access_token: "google-access-token",
        id_token: googleIdToken(google),
        token_type: "Bearer",
        expires_in: 3600,
      });
    }

    if (url.startsWith(GOOGLE_CERTS_URL)) {
      return Response.json(googleCerts());
    }

    if (url.startsWith(TURNSTILE_SITEVERIFY_URL)) {
      return Response.json({ success: turnstileSuccess });
    }

    return realFetch(input, init);
  });
}

async function googleSignIn(browser: Browser, requestSignUp: boolean): Promise<Response> {
  const start = await browser.post("/sign-in/social", {
    provider: "google",
    callbackURL: `${APP_ORIGIN}/dashboard`,
    errorCallbackURL: `${APP_ORIGIN}/login`,
    requestSignUp,
  });
  expect(start.status).toBe(httpStatus.OK);

  const { url } = z.object({ url: z.string() }).parse(await start.json());
  const state = new URL(url).searchParams.get("state");
  expect(state).not.toBeNull();

  return browser.get(`/callback/google?code=google-code&state=${state ?? ""}`);
}

function redirectError(res: Response): string | null {
  const location = res.headers.get("location");
  return location === null ? null : new URL(location).searchParams.get("error");
}

describe("password sign-in", () => {
  it("signs the user in with a session cookie scoped to the shared parent domain", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const browser = new Browser(auth.auth);

    const res = await browser.post("/sign-in/email", { email, password: PASSWORD });

    expect(res.status).toBe(httpStatus.OK);
    const sessionCookie = res.headers.getSetCookie().find((it) => it.includes("session_token="));
    expect(sessionCookie?.toLowerCase()).toContain(`domain=${COOKIE_DOMAIN}`);
    expect(await browser.sessionEmail()).toBe(email);
  });
});

describe("session user hook", () => {
  const SignedInBodySchema = z.object({ user: z.object({ id: z.string() }) });

  it("reports the id of the user a sign-in resolves", async () => {
    const email = await signedUpUser(harness());
    const auth = harness();

    const res = await new Browser(auth.auth).post("/sign-in/email", { email, password: PASSWORD });

    expect(res.status).toBe(httpStatus.OK);
    expect(auth.outbox.sessionUsers).toEqual([SignedInBodySchema.parse(await res.json()).user.id]);
  });

  it("reports the id of the session's user on a signed-in request", async () => {
    const email = await signedUpUser(harness());
    const auth = harness();
    const browser = new Browser(auth.auth);
    const signIn = await browser.post("/sign-in/email", { email, password: PASSWORD });
    const userId = SignedInBodySchema.parse(await signIn.json()).user.id;
    auth.outbox.sessionUsers.length = 0;

    const res = await browser.get("/list-sessions");

    expect(res.status).toBe(httpStatus.OK);
    expect(auth.outbox.sessionUsers).toEqual([userId]);
  });

  it("reports no one for a refused sign-in or a request without a session", async () => {
    const email = await signedUpUser(harness());
    const auth = harness();
    const browser = new Browser(auth.auth);

    const refused = await browser.post("/sign-in/email", { email, password: "wrong-password-1" });
    const anonymous = await browser.get("/get-session");

    expect(refused.status).toBe(httpStatus.UNAUTHORIZED);
    expect(anonymous.status).toBe(httpStatus.OK);
    expect(auth.outbox.sessionUsers).toEqual([]);
  });
});

describe("magic link", () => {
  it("emails a link that signs the account owner in", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const browser = new Browser(auth.auth);

    const res = await browser.post("/sign-in/magic-link", { email });

    expect(res.status).toBe(httpStatus.OK);
    const link = auth.outbox.magicLink.find((it) => it.to === email);
    expect(link).toBeDefined();
    await browser.get(link?.url ?? "");
    expect(await browser.sessionEmail()).toBe(email);
  });

  it("never signs up an email that has no account", async () => {
    const auth = harness();
    const email = uniqueEmail("stranger");
    const browser = new Browser(auth.auth);

    await browser.post("/sign-in/magic-link", { email, callbackURL: `${APP_ORIGIN}/dashboard` });
    const link = auth.outbox.magicLink.find((it) => it.to === email);
    const res = await browser.get(link?.url ?? "");

    expect(redirectError(res)).toBe("new_user_signup_disabled");
    expect(await database.prisma.user.count({ where: { email } })).toBe(0);
    expect(auth.outbox.signups.some((it) => it.email === email)).toBe(false);
  });
});

describe("password change", () => {
  it("emails the account owner a notice once the password changes", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const browser = new Browser(auth.auth);
    await browser.post("/sign-in/email", { email, password: PASSWORD });

    const res = await browser.post("/change-password", {
      currentPassword: PASSWORD,
      newPassword: "a-brand-new-password",
    });

    expect(res.status).toBe(httpStatus.OK);
    await vi.waitFor(() => expect(auth.outbox.passwordChanged).toEqual([email]));
    const relogin = await new Browser(auth.auth).post("/sign-in/email", {
      email,
      password: "a-brand-new-password",
    });
    expect(relogin.status).toBe(httpStatus.OK);
  });

  it("sends no notice when the current password is wrong and the password stays", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const browser = new Browser(auth.auth);
    await browser.post("/sign-in/email", { email, password: PASSWORD });

    const res = await browser.post("/change-password", {
      currentPassword: "not-the-password",
      newPassword: "a-brand-new-password",
    });

    expect(res.status).toBeGreaterThanOrEqual(httpStatus.BAD_REQUEST);
    const relogin = await new Browser(auth.auth).post("/sign-in/email", {
      email,
      password: PASSWORD,
    });
    expect(relogin.status).toBe(httpStatus.OK);
    expect(auth.outbox.passwordChanged).toEqual([]);
  });

  it("gives the browser that made it a new session and ends every other one", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const browser = await signIn(auth, email, PASSWORD);
    const otherDevice = await signIn(auth, email, PASSWORD);
    const sessionsBefore = await storedSessionIds(email);

    const res = await browser.post("/change-password", {
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
    });

    expect(res.status).toBe(httpStatus.OK);
    expect(await browser.storedSessionEmail()).toBe(email);
    expect(await otherDevice.storedSessionEmail()).toBeNull();
    const sessionsAfter = await storedSessionIds(email);
    expect(sessionsAfter).toHaveLength(1);
    expect(sessionsBefore).not.toContain(sessionsAfter[0]);
  });

  it("refused for a wrong current password signs out no device", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const browser = await signIn(auth, email, PASSWORD);
    const otherDevice = await signIn(auth, email, PASSWORD);

    const res = await browser.post("/change-password", {
      currentPassword: "not-the-password",
      newPassword: NEW_PASSWORD,
      revokeOtherSessions: true,
    });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(await browser.storedSessionEmail()).toBe(email);
    expect(await otherDevice.storedSessionEmail()).toBe(email);
  });

  it("sends no change notice for other authenticated account updates", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const browser = new Browser(auth.auth);
    await browser.post("/sign-in/email", { email, password: PASSWORD });

    const res = await browser.post("/update-user", { name: "Renamed User" });

    expect(res.status).toBe(httpStatus.OK);
    expect(auth.outbox.passwordChanged).toEqual([]);
  });
});

describe("a browser that a password reset signed out", () => {
  it("cannot outlive its cached session by updating the profile", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const browser = await signIn(auth, email, PASSWORD);
    await resetPassword(auth, await passwordResetToken(auth, email));
    const resetAt = Date.now();
    vi.useFakeTimers({ toFake: ["Date"] });

    vi.setSystemTime(resetAt + 50 * time.ONE_SECOND);
    const updated = await browser.post("/update-user", { name: "Renamed User" });
    vi.setSystemTime(resetAt + 100 * time.ONE_SECOND);

    expect(await browser.sessionEmail()).toBeNull();
    expect(updated.status).toBe(httpStatus.UNAUTHORIZED);
    expect((await database.prisma.user.findUniqueOrThrow({ where: { email } })).name).toBe(
      "Test User",
    );
  });

  it("is signed in again by its verification link, not left with the ended session", async () => {
    stubExternalServices(null);
    const auth = harness({ e2e: false });
    const email = uniqueEmail("human");
    const browser = new Browser(auth.auth);
    await signUp(browser, email, {}, { "x-captcha-response": "good-token" });
    const link = auth.outbox.verification.find((it) => it.to === email);
    const mailbox = harness();
    await resetPassword(mailbox, await passwordResetToken(mailbox, email));
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 50 * time.ONE_SECOND });
    expect(await browser.sessionEmail(), "the ended session should still be cached").toBe(email);

    await browser.get(link?.url ?? "");

    expect(await browser.storedSessionEmail()).toBe(email);
    expect((await database.prisma.user.findUniqueOrThrow({ where: { email } })).emailVerified).toBe(
      true,
    );
  });
});

describe("profile picture update", () => {
  async function signedInUser(auth: AuthHarness): Promise<SignedInUser> {
    const email = await signedUpUser(auth);
    const browser = new Browser(auth.auth);
    await browser.post("/sign-in/email", { email, password: PASSWORD });
    return { browser, email };
  }

  async function storedImage(email: string): Promise<string | null> {
    return (await database.prisma.user.findUniqueOrThrow({ where: { email } })).image;
  }

  it("stores a picture hosted on the avatar CDN, refuses one on a lookalike host keeping the stored one, and clears it again with null", async () => {
    const { browser, email } = await signedInUser(harness());
    const hosted = `${HOSTED_AVATAR_URL_PREFIX}avatars/user/picture.png`;

    const set = await browser.post("/update-user", { image: hosted });

    expect(set.status).toBe(httpStatus.OK);
    expect(await storedImage(email)).toBe(hosted);

    const refused = await browser.post("/update-user", {
      image: `${HOSTED_AVATAR_URL_PREFIX.slice(0, -1)}.evil.example/avatars/user/picture.png`,
    });

    expect(refused.status).toBe(httpStatus.BAD_REQUEST);
    expect(await errorCode(refused)).toBe("INVALID_DATA");
    expect(await storedImage(email)).toBe(hosted);

    const cleared = await browser.post("/update-user", { image: null });

    expect(cleared.status).toBe(httpStatus.OK);
    expect(await storedImage(email)).toBeNull();
  });
});

describe("email sign-up", () => {
  it("in e2e mode verifies the email at once and reports an email signup", async () => {
    const auth = harness();
    const email = uniqueEmail("e2e");

    const res = await signUp(new Browser(auth.auth), email);

    expect(res.status).toBe(httpStatus.OK);
    const user = await database.prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.emailVerified).toBe(true);
    expect(auth.outbox.signups).toEqual([
      { userId: user.id, email, name: "Test User", createdAt: user.createdAt, method: "email" },
    ]);
  });

  it("reports no signup for an account the server creates outside any auth request", async () => {
    const auth = harness();
    const email = uniqueEmail("server");
    const context = await auth.auth.$context;

    const user = await context.internalAdapter.createUser(
      { email, name: "Server User" },
      { method: "admin" },
    );

    expect(user.email).toBe(email);
    expect(auth.outbox.signups).toEqual([]);
  });

  it("outside e2e refuses a sign-up without a Turnstile token and creates nobody", async () => {
    const auth = harness({ e2e: false });
    const email = uniqueEmail("bot");

    const res = await signUp(new Browser(auth.auth), email);

    expect(res.status).toBeGreaterThanOrEqual(httpStatus.BAD_REQUEST);
    expect(await database.prisma.user.count({ where: { email } })).toBe(0);
    expect(auth.outbox.verification).toEqual([]);
  });

  it("outside e2e refuses a sign-up whose Turnstile token fails verification", async () => {
    stubExternalServices(null, false);
    const auth = harness({ e2e: false });
    const email = uniqueEmail("bot");

    const res = await signUp(
      new Browser(auth.auth),
      email,
      {},
      { "x-captcha-response": "bad-token" },
    );

    expect(res.status).toBe(httpStatus.FORBIDDEN);
    expect(await database.prisma.user.count({ where: { email } })).toBe(0);
  });

  it("outside e2e keeps a captcha-verified sign-up unverified until its emailed link is followed", async () => {
    stubExternalServices(null);
    const auth = harness({ e2e: false });
    const email = uniqueEmail("human");
    const browser = new Browser(auth.auth);

    const res = await signUp(browser, email, {}, { "x-captcha-response": "good-token" });

    expect(res.status).toBe(httpStatus.OK);
    expect((await database.prisma.user.findUniqueOrThrow({ where: { email } })).emailVerified).toBe(
      false,
    );
    const link = auth.outbox.verification.find((it) => it.to === email);
    await browser.get(link?.url ?? "");
    expect((await database.prisma.user.findUniqueOrThrow({ where: { email } })).emailVerified).toBe(
      true,
    );
  });

  describe("verification link with a repeated parameter", () => {
    const SIGNUP_RETURN_URL = `${APP_ORIGIN}/account?tab=new`;

    async function signUpVerificationLink(auth: AuthHarness, email: string): Promise<URL> {
      stubExternalServices(null);
      const res = await signUp(
        new Browser(auth.auth),
        email,
        { callbackURL: SIGNUP_RETURN_URL },
        { "x-captcha-response": "good-token" },
      );
      expect(res.status).toBe(httpStatus.OK);

      return new URL(auth.outbox.verification.find((it) => it.to === email)?.url ?? "");
    }

    async function emailVerified(email: string): Promise<boolean> {
      return (await database.prisma.user.findUniqueOrThrow({ where: { email } })).emailVerified;
    }

    it("verifies the email and returns to the link's own callback when a second callback is appended", async () => {
      const auth = harness({ e2e: false });
      const email = uniqueEmail("human");
      const link = await signUpVerificationLink(auth, email);
      link.searchParams.append("callbackURL", `${APP_ORIGIN}/dashboard`);

      const res = await new Browser(auth.auth).get(link.toString());

      expect(res.headers.get("location")).toBe(SIGNUP_RETURN_URL);
      expect(await emailVerified(email)).toBe(true);
    });

    it("returns to the link's callback with INVALID_TOKEN and leaves the email unverified when the token is repeated", async () => {
      const auth = harness({ e2e: false });
      const email = uniqueEmail("human");
      const link = await signUpVerificationLink(auth, email);
      link.searchParams.append("token", link.searchParams.get("token") ?? "");

      const res = await new Browser(auth.auth).get(link.toString());

      expect(redirectError(res)).toBe("INVALID_TOKEN");
      expect(res.headers.get("location")?.startsWith(SIGNUP_RETURN_URL)).toBe(true);
      expect(await emailVerified(email)).toBe(false);
    });
  });

  it("re-hosts an http(s) avatar given at sign-up", async () => {
    const auth = harness();
    const email = uniqueEmail("avatar");
    const imageUrl = "https://avatars.example.com/me.png";

    await signUp(new Browser(auth.auth), email, { image: imageUrl });

    const user = await database.prisma.user.findUniqueOrThrow({ where: { email } });
    expect(auth.outbox.rehosted).toEqual([{ userId: user.id, imageUrl }]);
  });

  it("never fetches an avatar that is not a remote http(s) URL", async () => {
    const auth = harness();
    const context = await auth.auth.$context;
    const notHttp = fc.oneof(
      fc
        .tuple(fc.constantFrom("file:", "data:", "javascript:", "ftp:", "blob:"), fc.webAuthority())
        .map(([scheme, authority]) => `${scheme}//${authority}/avatar.png`),
      fc.string({ minLength: 1 }).filter((it) => !/^\s*https?:/i.test(it)),
    );

    await fc.assert(
      fc.asyncProperty(notHttp, async (image) => {
        await context.internalAdapter.createUser(
          { email: uniqueEmail("odd-avatar"), name: "Odd Avatar", image },
          { method: "admin" },
        );
        expect(auth.outbox.rehosted).toEqual([]);
      }),
      { numRuns: 12 },
    );
  });
});

describe("email change", () => {
  async function requestEmailChange(
    auth: AuthHarness,
    email: string,
    newEmail: string,
  ): Promise<Browser> {
    const requester = new Browser(auth.auth);
    await requester.post("/sign-in/email", { email, password: PASSWORD });

    const res = await requester.post("/change-email", { newEmail });

    expect(res.status).toBe(httpStatus.OK);
    return requester;
  }

  function approvalLink(auth: AuthHarness, newEmail: string): string {
    const confirmation = auth.outbox.changeEmailConfirmation.find((it) => it.newEmail === newEmail);
    expect(confirmation).toBeDefined();

    return confirmation?.url ?? "";
  }

  async function approvedVerificationUrl(auth: AuthHarness, newEmail: string): Promise<string> {
    await new Browser(auth.auth).get(approvalPageClick(approvalLink(auth, newEmail)));
    const verification = auth.outbox.changeEmailVerification.find((it) => it.to === newEmail);
    expect(verification).toBeDefined();

    return verification?.url ?? "";
  }

  it("asks only the current address of a verified account to approve, and changes nothing until it does", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const newEmail = uniqueEmail("moved");

    await requestEmailChange(auth, email, newEmail);

    expect(auth.outbox.changeEmailConfirmation).toEqual([
      { to: email, newEmail, url: expect.any(String) },
    ]);
    expect(auth.outbox.changeEmailVerification).toEqual([]);
    expect(auth.outbox.verification.filter((it) => it.to === newEmail)).toEqual([]);
    expect((await database.prisma.user.findUniqueOrThrow({ where: { email } })).emailVerified).toBe(
      true,
    );
    expect(await database.prisma.user.count({ where: { email: newEmail } })).toBe(0);
  });

  it("answers a verify-email request without a token with 400, not a server error", async () => {
    const res = await new Browser(harness().auth).get("/verify-email");

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
  });

  it("emails the current address a link to the approval page carrying only the token", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const newEmail = uniqueEmail("moved");
    await requestEmailChange(auth, email, newEmail);
    const link = new URL(approvalLink(auth, newEmail));

    expect(`${link.origin}${link.pathname}`).toBe(EMAIL_CHANGE_APPROVAL_PAGE);
    expect([...link.searchParams.keys()]).toEqual(["token"]);
  });

  it("approves a change once, refusing every replay of the approval without emailing the new address again", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const newEmail = uniqueEmail("moved");
    await requestEmailChange(auth, email, newEmail);
    const approval = approvalPageClick(approvalLink(auth, newEmail));
    const withCallback = new URL(approval);
    withCallback.searchParams.set("callbackURL", EMAIL_CHANGE_APPROVAL_PAGE);
    const toAnotherSite = new URL(approval);
    toAnotherSite.searchParams.set("callbackURL", "https://attacker.example/");

    const approved = await new Browser(auth.auth).get(approval);
    const replay = await new Browser(auth.auth).get(approval);
    const replayWithCallback = await new Browser(auth.auth).get(withCallback.toString());
    const replayToAnotherSite = await new Browser(auth.auth).get(toAnotherSite.toString());

    expect(approved.status).toBe(httpStatus.OK);
    expect(replay.status).toBe(httpStatus.UNAUTHORIZED);
    expect(await errorCode(replay)).toBe("INVALID_TOKEN");
    expect(
      new URL(replayWithCallback.headers.get("location") ?? APP_ORIGIN).searchParams.get("error"),
    ).toBe("INVALID_TOKEN");
    expect(replayToAnotherSite.status).toBe(httpStatus.UNAUTHORIZED);
    expect(replayToAnotherSite.headers.get("location")).toBeNull();
    expect(auth.outbox.changeEmailVerification.filter((it) => it.to === newEmail)).toHaveLength(1);
  });

  it("keeps the approval usable after a browser signed in to another account is refused it", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const newEmail = uniqueEmail("moved");
    await requestEmailChange(auth, email, newEmail);
    const approval = approvalPageClick(approvalLink(auth, newEmail));
    const otherAccount = new Browser(auth.auth);
    expect((await signUp(otherAccount, uniqueEmail("other"))).status).toBe(httpStatus.OK);

    const refused = await otherAccount.get(approval);

    expect(refused.status).toBe(httpStatus.UNAUTHORIZED);
    expect(await errorCode(refused)).toBe("INVALID_USER");
    expect(auth.outbox.changeEmailVerification).toEqual([]);

    await new Browser(auth.auth).get(approval);

    expect(auth.outbox.changeEmailVerification.filter((it) => it.to === newEmail)).toHaveLength(1);
  });

  it("spends the approval in a browser whose session of another account has ended", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const newEmail = uniqueEmail("moved");
    await requestEmailChange(auth, email, newEmail);
    const approval = approvalPageClick(approvalLink(auth, newEmail));
    const otherEmail = uniqueEmail("other");
    const otherAccount = new Browser(auth.auth);
    await signUp(otherAccount, otherEmail);
    await resetPassword(auth, await passwordResetToken(auth, otherEmail));

    const approved = await otherAccount.get(approval);
    const replay = await new Browser(auth.auth).get(approval);

    expect(approved.status).toBe(httpStatus.OK);
    expect(replay.status).toBe(httpStatus.UNAUTHORIZED);
    expect(await errorCode(replay)).toBe("INVALID_TOKEN");
    expect(auth.outbox.changeEmailVerification.filter((it) => it.to === newEmail)).toHaveLength(1);
  });

  it("moves the email but signs nobody in when the browser that confirms had its session ended", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const newEmail = uniqueEmail("moved");
    const requester = await requestEmailChange(auth, email, newEmail);
    const link = await approvedVerificationUrl(auth, newEmail);
    await resetPassword(auth, await passwordResetToken(auth, email));
    const resetAt = Date.now();
    vi.useFakeTimers({ toFake: ["Date"] });

    vi.setSystemTime(resetAt + 50 * time.ONE_SECOND);
    const confirmed = await requester.get(link);
    vi.setSystemTime(resetAt + 100 * time.ONE_SECOND);

    expect(confirmed.headers.get("location")).toBe(EMAIL_CHANGED_URL);
    expect(await database.prisma.user.count({ where: { email: newEmail } })).toBe(1);
    expect(await requester.sessionEmail()).toBeNull();
  });

  it("moves the email once the owner approves and the new address confirms, then notifies the old address and signs out every other session", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const newEmail = uniqueEmail("moved");
    const otherDevice = new Browser(auth.auth);
    await otherDevice.post("/sign-in/email", { email, password: PASSWORD });
    const requester = await requestEmailChange(auth, email, newEmail);

    await new Browser(auth.auth).get(approvalPageClick(approvalLink(auth, newEmail)));

    expect(await database.prisma.user.count({ where: { email: newEmail } })).toBe(0);
    expect(auth.outbox.emailChanged).toEqual([]);
    const verification = auth.outbox.changeEmailVerification.find((it) => it.to === newEmail);
    expect(verification).toBeDefined();
    const newInbox = new Browser(auth.auth);

    const confirmed = await newInbox.get(verification?.url ?? "");

    expect(confirmed.headers.get("location")).toBe(EMAIL_CHANGED_URL);
    const user = await database.prisma.user.findUniqueOrThrow({ where: { email: newEmail } });
    expect(user.emailVerified).toBe(true);
    expect(await database.prisma.user.count({ where: { email } })).toBe(0);
    expect(auth.outbox.emailChanged).toEqual([{ to: email, newEmail }]);
    expect(await requester.storedSessionEmail()).toBeNull();
    expect(await otherDevice.storedSessionEmail()).toBeNull();
  });

  it("returns to the email-changed page, notifies the old address and signs out the other sessions though the link's callback was rewritten to report an error", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const newEmail = uniqueEmail("moved");
    const requester = await requestEmailChange(auth, email, newEmail);
    const link = new URL(await approvedVerificationUrl(auth, newEmail));
    link.searchParams.set("callbackURL", "/?error=1");

    const res = await new Browser(auth.auth).get(link.toString());

    expect(res.headers.get("location")).toBe(EMAIL_CHANGED_URL);
    expect(await database.prisma.user.count({ where: { email: newEmail } })).toBe(1);
    expect(auth.outbox.emailChanged).toEqual([{ to: email, newEmail }]);
    expect(await requester.storedSessionEmail()).toBeNull();
  });

  it("signs out the newest session of an account that has more sessions than a single read returns", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const newEmail = uniqueEmail("moved");
    const { id: userId } = await database.prisma.user.findUniqueOrThrow({
      where: { email },
      select: { id: true },
    });
    const staleSessions = Array.from({ length: FIND_MANY_DEFAULT_LIMIT + 1 }, (_, index) => ({
      id: `${STALE_SESSION_ID_SORTING_FIRST}-${userId}-${index}`,
      token: `${STALE_SESSION_ID_SORTING_FIRST}-${userId}-${index}`,
      userId,
      expiresAt: STALE_SESSION_EXPIRED_AT,
    }));
    await Promise.all(
      chunkBoundParameters(staleSessions, SESSION_COLUMNS).map((data) =>
        database.prisma.session.createMany({ data }),
      ),
    );
    await requestEmailChange(auth, email, newEmail);
    const newest = new Browser(auth.auth);
    await newest.post("/sign-in/email", { email, password: PASSWORD });

    await new Browser(auth.auth).get(await approvedVerificationUrl(auth, newEmail));

    expect(await newest.storedSessionEmail()).toBeNull();
    expect(await sessionCount(newEmail)).toBe(0);
  });

  it("keeps the browser that confirms the new address signed in as it, and signs out the account's other sessions", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const newEmail = uniqueEmail("moved");
    const otherDevice = new Browser(auth.auth);
    await otherDevice.post("/sign-in/email", { email, password: PASSWORD });
    const requester = await requestEmailChange(auth, email, newEmail);

    const res = await requester.get(await approvedVerificationUrl(auth, newEmail));

    expect(res.headers.get("location")).toBe(EMAIL_CHANGED_URL);
    expect(await requester.storedSessionEmail()).toBe(newEmail);
    expect(await otherDevice.storedSessionEmail()).toBeNull();
    expect(await sessionCount(newEmail)).toBe(1);
  });

  it("moves the email to the email-changed page when the new-address link carries a second callback", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const newEmail = uniqueEmail("moved");
    await requestEmailChange(auth, email, newEmail);
    const link = new URL(await approvedVerificationUrl(auth, newEmail));
    link.searchParams.append("callbackURL", "https://attacker.example/");

    const res = await new Browser(auth.auth).get(link.toString());

    expect(res.headers.get("location")).toBe(EMAIL_CHANGED_URL);
    expect(await database.prisma.user.count({ where: { email: newEmail } })).toBe(1);
    expect(auth.outbox.emailChanged).toEqual([{ to: email, newEmail }]);
  });

  it("sends a new-address link whose token is repeated to the email-changed page with INVALID_TOKEN, leaving the email in place", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const newEmail = uniqueEmail("moved");
    await requestEmailChange(auth, email, newEmail);
    const link = new URL(await approvedVerificationUrl(auth, newEmail));
    link.searchParams.append("token", link.searchParams.get("token") ?? "");

    const res = await new Browser(auth.auth).get(link.toString());

    expect(redirectError(res)).toBe("INVALID_TOKEN");
    expect(res.headers.get("location")?.startsWith(EMAIL_CHANGED_URL)).toBe(true);
    expect(await database.prisma.user.count({ where: { email } })).toBe(1);
    expect(auth.outbox.emailChanged).toEqual([]);
  });

  it("refuses an approval link with a repeated callback or token by redirecting with INVALID_TOKEN, and keeps the approval usable", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const newEmail = uniqueEmail("moved");
    await requestEmailChange(auth, email, newEmail);
    const approval = approvalPageClick(approvalLink(auth, newEmail));
    const repeatedCallback = new URL(approval);
    repeatedCallback.searchParams.append("callbackURL", EMAIL_CHANGE_APPROVAL_PAGE);
    repeatedCallback.searchParams.append("callbackURL", EMAIL_CHANGE_APPROVAL_PAGE);
    const repeatedToken = new URL(approval);
    repeatedToken.searchParams.append("token", repeatedToken.searchParams.get("token") ?? "");

    const refusals = [
      await new Browser(auth.auth).get(repeatedCallback.toString()),
      await new Browser(auth.auth).get(repeatedToken.toString()),
    ];

    expect(refusals.map(redirectError)).toEqual(["INVALID_TOKEN", "INVALID_TOKEN"]);
    expect(auth.outbox.changeEmailVerification).toEqual([]);
    expect((await new Browser(auth.auth).get(approval)).status).toBe(httpStatus.OK);
    expect(auth.outbox.changeEmailVerification.filter((it) => it.to === newEmail)).toHaveLength(1);
  });

  it("still signs out the other sessions and notifies the old address when the link is opened without its callback", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const newEmail = uniqueEmail("moved");
    const requester = await requestEmailChange(auth, email, newEmail);
    const link = new URL(await approvedVerificationUrl(auth, newEmail));
    link.searchParams.delete("callbackURL");

    const res = await new Browser(auth.auth).get(link.toString());

    expect(res.status).toBe(httpStatus.OK);
    expect(auth.outbox.emailChanged).toEqual([{ to: email, newEmail }]);
    expect(await requester.storedSessionEmail()).toBeNull();
  });

  it("leaves the sessions of whoever holds the new address alone when their browser opens the link, and notifies no one", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const newEmail = uniqueEmail("taken");
    await requestEmailChange(auth, email, newEmail);
    const verificationUrl = await approvedVerificationUrl(auth, newEmail);
    const holder = new Browser(auth.auth);
    expect((await signUp(holder, newEmail)).status).toBe(httpStatus.OK);
    const holderOtherDevice = new Browser(auth.auth);
    await holderOtherDevice.post("/sign-in/email", { email: newEmail, password: PASSWORD });

    const res = await holder.get(verificationUrl);

    expect(new URL(res.headers.get("location") ?? APP_ORIGIN).searchParams.get("error")).toBe(
      "INVALID_USER",
    );
    expect(await holder.storedSessionEmail()).toBe(newEmail);
    expect(await holderOtherDevice.storedSessionEmail()).toBe(newEmail);
    expect(auth.outbox.emailChanged).toEqual([]);
    expect(await database.prisma.user.count({ where: { email } })).toBe(1);
  });

  it("disconnects the account's assistants once the email moves", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const newEmail = uniqueEmail("moved");
    const assistant = await connectAssistant(auth, await signIn(auth, email, PASSWORD));
    const requester = await requestEmailChange(auth, email, newEmail);

    await requester.get(await approvedVerificationUrl(auth, newEmail));

    expect(await requester.storedSessionEmail()).toBe(newEmail);
    await expectDisconnected(auth, assistant, requester);
  });

  it("voids every password reset link sent to the old address once the email moves", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const newEmail = uniqueEmail("moved");
    const resetToken = await passwordResetToken(auth, email);
    await requestEmailChange(auth, email, newEmail);
    await new Browser(auth.auth).get(await approvedVerificationUrl(auth, newEmail));

    const reset = await resetPassword(auth, resetToken);

    expect(reset.status).toBe(httpStatus.BAD_REQUEST);
    const login = await new Browser(auth.auth).post("/sign-in/email", {
      email: newEmail,
      password: PASSWORD,
    });
    expect(login.status).toBe(httpStatus.OK);
  });
});

describe("Google sign-in", () => {
  it("reports a requested Google sign-up as a google signup and re-hosts its avatar", async () => {
    const profile: GoogleProfile = {
      sub: "google-sub-new",
      email: uniqueEmail("google"),
      name: "Google User",
      picture: "https://lh3.googleusercontent.com/a/photo.png",
    };
    stubExternalServices(profile);
    const auth = harness();
    const browser = new Browser(auth.auth);

    const res = await googleSignIn(browser, true);

    expect(redirectError(res)).toBeNull();
    const user = await database.prisma.user.findUniqueOrThrow({ where: { email: profile.email } });
    expect(auth.outbox.signups.map((it) => ({ email: it.email, method: it.method }))).toEqual([
      { email: profile.email, method: "google" },
    ]);
    expect(auth.outbox.rehosted).toEqual([{ userId: user.id, imageUrl: profile.picture }]);
    expect(await browser.sessionEmail()).toBe(profile.email);
  });

  it("never creates an account from a Google sign-in that did not ask to sign up", async () => {
    const profile: GoogleProfile = {
      sub: "google-sub-implicit",
      email: uniqueEmail("google-implicit"),
      name: "Implicit User",
      picture: "https://lh3.googleusercontent.com/a/other.png",
    };
    stubExternalServices(profile);
    const auth = harness();

    const res = await googleSignIn(new Browser(auth.auth), false);

    expect(redirectError(res)).not.toBeNull();
    expect(await database.prisma.user.count({ where: { email: profile.email } })).toBe(0);
    expect(auth.outbox.signups).toEqual([]);
    expect(auth.outbox.rehosted).toEqual([]);
  });

  it("creates an account from a verified Google ID token only once the sign-up is requested", async () => {
    const profile: GoogleProfile = {
      sub: "google-sub-id-token",
      email: uniqueEmail("google-id-token"),
      name: "Token User",
      picture: "https://lh3.googleusercontent.com/a/token.png",
    };
    stubExternalServices(null);
    const auth = harness();
    const browser = new Browser(auth.auth);
    const body = { provider: "google", idToken: { token: googleIdToken(profile) } };

    const implicit = await browser.post("/sign-in/social", body);

    expect(implicit.status).toBe(httpStatus.UNAUTHORIZED);
    expect(await database.prisma.user.count({ where: { email: profile.email } })).toBe(0);

    const requested = await browser.post("/sign-in/social", { ...body, requestSignUp: true });

    expect(requested.status).toBe(httpStatus.OK);
    expect(await browser.sessionEmail()).toBe(profile.email);
  });

  it("ends on the error page when the return from Google has no state", async () => {
    const res = await new Browser(harness().auth).get("/callback/google?code=google-code");

    expect(res.headers.get("location")?.startsWith(`${OAUTH_ERROR_PAGE}?`)).toBe(true);
    expect(redirectError(res)).toBe("state_not_found");
  });

  it("offers no Google sign-in when Google OAuth is not configured", async () => {
    stubExternalServices(null);
    const auth = harness({ e2e: true, googleEnabled: false });

    const res = await new Browser(auth.auth).post("/sign-in/social", {
      provider: "google",
      callbackURL: `${APP_ORIGIN}/dashboard`,
    });

    expect(res.status).toBe(httpStatus.NOT_FOUND);
  });
});

describe("Better Auth's own per-address limits", () => {
  const ALLOWED_IN_TEN_SECONDS = 3;
  const LOGIN_LINKS_BETTER_AUTH_ALLOWS = 5;

  type Attempt = (headers: Record<string, string>) => Promise<Response>;

  async function limitedHarness(): Promise<AuthHarness> {
    const auth = harness();
    (await auth.auth.$context).rateLimit.enabled = true;

    return auth;
  }

  async function statusesOf(
    attempt: Attempt,
    visits: ReadonlyArray<Record<string, string>>,
  ): Promise<number[]> {
    const statuses: number[] = [];

    for (const headers of visits) {
      statuses.push((await attempt(headers)).status);
    }

    return statuses;
  }

  async function expectOwnAllowance(attempt: Attempt): Promise<void> {
    const busy = { "cf-connecting-ip": "203.0.113.7" };
    const other = { "cf-connecting-ip": "203.0.113.8" };
    const allowance = Array.from({ length: ALLOWED_IN_TEN_SECONDS }, () => httpStatus.OK);

    expect(await statusesOf(attempt, [busy, busy, busy, busy])).toEqual([
      ...allowance,
      httpStatus.TOO_MANY_REQUESTS,
    ]);
    expect(await statusesOf(attempt, [other, other, other, other])).toEqual([
      ...allowance,
      httpStatus.TOO_MANY_REQUESTS,
    ]);
  }

  it("give every visitor their own sign-ins", async () => {
    const email = await signedUpUser(harness());
    const auth = await limitedHarness();

    await expectOwnAllowance(async (headers) =>
      new Browser(auth.auth).post("/sign-in/email", { email, password: PASSWORD }, headers),
    );
  });

  it("give every visitor their own sign-ups", async () => {
    const auth = await limitedHarness();

    await expectOwnAllowance(async (headers) =>
      signUp(new Browser(auth.auth), uniqueEmail("limited"), {}, headers),
    );
  });

  it("give no fresh sign-ins for a forged x-forwarded-for", async () => {
    const email = await signedUpUser(harness());
    const auth = await limitedHarness();
    const forged = ["198.51.100.1", "198.51.100.2", "198.51.100.3", "198.51.100.4"].map(
      (address) => ({ "cf-connecting-ip": "203.0.113.9", "x-forwarded-for": address }),
    );

    const statuses = await statusesOf(
      async (headers) =>
        new Browser(auth.auth).post("/sign-in/email", { email, password: PASSWORD }, headers),
      forged,
    );

    expect(statuses.indexOf(httpStatus.TOO_MANY_REQUESTS)).toBe(ALLOWED_IN_TEN_SECONDS);
  });

  it("leave login links to the api, which promised them", async () => {
    const auth = await limitedHarness();
    const headers = { "cf-connecting-ip": "203.0.113.10" };
    const visits = Array.from({ length: LOGIN_LINKS_BETTER_AUTH_ALLOWS + 1 }, () => headers);

    const statuses = await statusesOf(
      async (from) =>
        new Browser(auth.auth).post("/sign-in/magic-link", { email: uniqueEmail("link") }, from),
      visits,
    );

    expect(statuses).toEqual(visits.map(() => httpStatus.OK));
  });

  it("leave the OAuth addresses to the api and still hold elsewhere", async () => {
    const auth = harness();
    const browser = new Browser(auth.auth);
    const { rateLimit } = await auth.auth.$context;
    rateLimit.enabled = true;
    rateLimit.max = 1;

    const secondStatus = async (call: () => Promise<Response>): Promise<number> => {
      await call();
      return (await call()).status;
    };

    const oauthStatuses = [
      await secondStatus(() => browser.postForm("/oauth2/token", { grant_type: "refresh_token" })),
      await secondStatus(() => browser.post("/oauth2/register", {})),
      await secondStatus(() => browser.get("/oauth2/authorize")),
      await secondStatus(() => browser.get("/jwks")),
      await secondStatus(() => browser.get(`${API_ORIGIN}/.well-known/oauth-protected-resource`)),
      await secondStatus(() =>
        browser.get(`${API_ORIGIN}/.well-known/oauth-protected-resource/mcp`),
      ),
    ];

    expect(oauthStatuses).not.toContain(httpStatus.TOO_MANY_REQUESTS);
    expect(await secondStatus(() => browser.get("/get-session"))).toBe(
      httpStatus.TOO_MANY_REQUESTS,
    );
  });
});

describe("OAuth client management", () => {
  it("is refused to a signed-in person", async () => {
    const auth = harness();
    const browser = new Browser(auth.auth);
    const email = uniqueEmail("client-manager");
    expect((await signUp(browser, email)).status).toBe(httpStatus.OK);

    const res = await browser.post("/oauth2/create-client", {
      redirect_uris: ["https://assistant.example/callback"],
    });

    expect(res.status).toBe(httpStatus.UNAUTHORIZED);
    expect(await database.prisma.oauthClient.count({ where: { user: { email } } })).toBe(0);
  });
});

describe("cancelling an assistant's request", () => {
  it("answers the assistant with access_denied, also when the session is due for renewal", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const owner = await signIn(auth, email, PASSWORD);
    const { clientId } = await connectAssistant(auth, await signIn(auth, email, PASSWORD));
    await database.prisma.oauthConsent.deleteMany({ where: { user: { email } } });
    const consentPage = await askToConnect(owner, clientId, newVerifier());
    await database.prisma.session.updateMany({
      where: { user: { email } },
      data: { expiresAt: new Date(Date.now() + time.ONE_DAY) },
    });

    const cancelled = await answerConsent(owner, consentPage, false);

    const { url } = ConsentDecisionSchema.parse(await cancelled.json());
    expect(new URL(url).searchParams.get("error")).toBe("access_denied");
    expect(await database.prisma.oauthConsent.count({ where: { user: { email } } })).toBe(0);
  });
});

describe("a connected assistant", () => {
  it("is disconnected by a password reset", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const assistant = await connectAssistant(auth, await signIn(auth, email, PASSWORD));

    const reset = await resetPassword(auth, await passwordResetToken(auth, email));

    expect(reset.status).toBe(httpStatus.OK);
    await expectDisconnected(auth, assistant, await signIn(auth, email, NEW_PASSWORD));
  });

  it("cannot be connected again by a browser that was signed in before the reset", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const intruder = await signIn(auth, email, PASSWORD);
    const assistant = await connectAssistant(auth, intruder);
    await resetPassword(auth, await passwordResetToken(auth, email));

    const consentPage = await askToConnect(intruder, assistant.clientId, newVerifier());
    const agreed = await answerConsent(intruder, consentPage, true);

    expect(agreed.status).toBe(httpStatus.UNAUTHORIZED);
    expect(await database.prisma.oauthConsent.count({ where: { user: { email } } })).toBe(0);
    await expectDisconnected(auth, assistant, await signIn(auth, email, NEW_PASSWORD));
  });

  it.each<[string, Record<string, unknown>]>([
    ["/oauth2/update-consent", { update: { scopes: ["openid"] } }],
    ["/oauth2/delete-consent", {}],
  ])("keeps its new consent when that browser calls %s", async (path, body) => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const intruder = await signIn(auth, email, PASSWORD);
    await resetPassword(auth, await passwordResetToken(auth, email));
    await connectAssistant(auth, await signIn(auth, email, NEW_PASSWORD));
    const consent = await database.prisma.oauthConsent.findFirstOrThrow({
      where: { user: { email } },
    });

    const res = await intruder.post(path, { id: consent.id, ...body });

    expect(res.status).toBe(httpStatus.UNAUTHORIZED);
    expect(await database.prisma.oauthConsent.findUnique({ where: { id: consent.id } })).toEqual(
      consent,
    );
  });

  it.each<[string, string, Record<string, unknown>, string]>([
    [
      "a password change, also one that asks to keep the other devices",
      "/change-password",
      { currentPassword: PASSWORD, newPassword: NEW_PASSWORD, revokeOtherSessions: false },
      NEW_PASSWORD,
    ],
    ["signing out everywhere", "/revoke-sessions", {}, PASSWORD],
    ["signing out every other device", "/revoke-other-sessions", {}, PASSWORD],
  ])("is disconnected by %s", async (_action, path, body, password) => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const assistant = await connectAssistant(auth, await signIn(auth, email, PASSWORD));

    const res = await (await signIn(auth, email, PASSWORD)).post(path, body);

    expect(res.status).toBe(httpStatus.OK);
    await expectDisconnected(auth, assistant, await signIn(auth, email, password));
  });

  it("is disconnected when the mailbox owner first proves an address someone else signed up with, though that person had signed out", async () => {
    stubExternalServices(null);
    const auth = harness({ e2e: false });
    const email = uniqueEmail("squatted");
    const squatter = new Browser(auth.auth);
    await signUp(squatter, email, {}, { "x-captcha-response": "good-token" });
    const assistant = await connectAssistant(auth, squatter);
    await squatter.post("/sign-out", {});
    expect(await sessionCount(email)).toBe(0);

    const owner = await openMagicLink(auth, email);

    await expectDisconnected(auth, assistant, owner);
  });

  it("stays connected when a request that would disconnect it is refused", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const owner = await signIn(auth, email, PASSWORD);
    const assistant = await connectAssistant(auth, owner);

    const wrongPassword = await owner.post("/change-password", {
      currentPassword: "not-the-password",
      newPassword: NEW_PASSWORD,
      revokeOtherSessions: true,
    });
    await owner.post("/sign-out", {});
    const signedOut = await owner.post("/revoke-sessions", {});

    expect(wrongPassword.status).toBe(httpStatus.BAD_REQUEST);
    expect(signedOut.status).toBe(httpStatus.UNAUTHORIZED);
    expect((await refreshAssistant(auth, assistant)).status).toBe(httpStatus.OK);
  });

  it("keeps the old password when it cannot be disconnected, and the change works on the next try", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const owner = await signIn(auth, email, PASSWORD);
    const assistant = await connectAssistant(auth, owner);
    const change = { currentPassword: PASSWORD, newPassword: NEW_PASSWORD };

    await whileDisconnectFails(async () => {
      const failed = await owner.post("/change-password", change);

      expect(failed.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
      expect(auth.outbox.passwordChanged).toEqual([]);
    });

    const again = await signIn(auth, email, PASSWORD);
    const changed = await again.post("/change-password", change);

    expect(changed.status).toBe(httpStatus.OK);
    expect(auth.outbox.passwordChanged).toEqual([email]);
    await expectDisconnected(auth, assistant, again);
  });

  it("keeps the old password and the reset link when it cannot be disconnected, and the same link works on the next try", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const assistant = await connectAssistant(auth, await signIn(auth, email, PASSWORD));
    const resetToken = await passwordResetToken(auth, email);

    await whileDisconnectFails(async () => {
      const failed = await resetPassword(auth, resetToken);

      expect(failed.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
      expect(await sessionCount(email)).toBe(0);
    });

    await signIn(auth, email, PASSWORD);
    const reset = await resetPassword(auth, resetToken);

    expect(reset.status).toBe(httpStatus.OK);
    await expectDisconnected(auth, assistant, await signIn(auth, email, NEW_PASSWORD));
  });

  it("stays connected when a reset is refused for a password that is too short", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const assistant = await connectAssistant(auth, await signIn(auth, email, PASSWORD));

    const refused = await resetPassword(auth, await passwordResetToken(auth, email), "short");

    expect(refused.status).toBe(httpStatus.BAD_REQUEST);
    expect((await refreshAssistant(auth, assistant)).status).toBe(httpStatus.OK);
  });

  it("stays connected when an expired reset link is cleared, by its owner's refused reset or by another person's", async () => {
    const auth = harness();
    const [email, strangersEmail] = [await signedUpUser(auth), await signedUpUser(auth)];
    const assistant = await connectAssistant(auth, await signIn(auth, email, PASSWORD));
    const strangersToken = await passwordResetToken(auth, strangersEmail);
    const { id: userId } = await database.prisma.user.findUniqueOrThrow({ where: { email } });
    const sessions = await sessionCount(email);

    const resetWithExpiredLink = async (reset: (token: string | null) => Promise<Response>) => {
      const expiredToken = await passwordResetToken(auth, email);
      await database.prisma.verification.updateMany({
        where: { value: userId },
        data: { expiresAt: LONG_AGO },
      });

      const { status } = await reset(expiredToken);

      expect(await database.prisma.verification.count({ where: { value: userId } })).toBe(0);
      expect(await sessionCount(email)).toBe(sessions);
      return status;
    };

    expect(await resetWithExpiredLink(async (token) => resetPassword(harness(), token))).toBe(
      httpStatus.BAD_REQUEST,
    );
    expect(await resetWithExpiredLink(async () => resetPassword(harness(), strangersToken))).toBe(
      httpStatus.OK,
    );
    expect((await refreshAssistant(auth, assistant)).status).toBe(httpStatus.OK);
  });

  it("stays connected through a sign-out and a magic-link sign-in", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const browser = await signIn(auth, email, PASSWORD);
    const assistant = await connectAssistant(auth, browser);

    await browser.post("/sign-out", {});
    await openMagicLink(auth, email);

    expect((await refreshAssistant(auth, assistant)).status).toBe(httpStatus.OK);
  });

  it("is disconnected by a password reset that lands in the middle of its refresh", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const browser = await signIn(auth, email, PASSWORD);
    const assistant = await connectAssistant(auth, browser);
    await browser.post("/sign-out", {});
    const resetToken = await passwordResetToken(auth, email);
    const { adapter } = await auth.auth.$context;
    const create = adapter.create;
    vi.spyOn(adapter, "create").mockImplementationOnce(async (row) => {
      expect((await resetPassword(auth, resetToken)).status).toBe(httpStatus.OK);
      return create(row);
    });

    await expectRefreshRefused(auth, assistant);

    expect(await database.prisma.oauthRefreshToken.count({ where: { user: { email } } })).toBe(0);
  });

  it("gets no new tokens once its consent is gone", async () => {
    const auth = harness();
    const email = await signedUpUser(auth);
    const assistant = await connectAssistant(auth, await signIn(auth, email, PASSWORD));
    await database.prisma.oauthConsent.deleteMany({ where: { user: { email } } });

    await expectRefreshRefused(auth, assistant);

    expect(
      await database.prisma.oauthRefreshToken.count({
        where: { user: { email }, revoked: null },
      }),
    ).toBe(0);
  });

  it("counts as used on the day it is disconnected, unless its metadata document keeps that date", async () => {
    const auth = harness();
    const owner = await signIn(auth, await signedUpUser(auth), PASSWORD);
    const stranger = await signIn(auth, await signedUpUser(auth), PASSWORD);
    const { clientId: registered } = await connectAssistant(auth, owner);
    const { clientId: documented } = await connectAssistant(auth, owner);
    const { clientId: strangers } = await connectAssistant(auth, stranger);
    const clientIds = [registered, documented, strangers];
    await database.prisma.oauthClient.updateMany({
      where: { clientId: { in: clientIds } },
      data: { updatedAt: LONG_AGO },
    });
    await database.prisma.oauthClient.update({
      where: { clientId: documented },
      data: { clientDiscoveryId: "cimd" },
    });
    const disconnectedAt = Date.now();

    expect((await owner.post("/revoke-sessions", {})).status).toBe(httpStatus.OK);

    const clients = await database.prisma.oauthClient.findMany({
      where: { clientId: { in: clientIds } },
    });
    const updatedAt = new Map(clients.map((client) => [client.clientId, client.updatedAt]));
    expect(updatedAt.get(registered)?.getTime()).toBeGreaterThanOrEqual(disconnectedAt);
    expect(updatedAt.get(documented)).toEqual(LONG_AGO);
    expect(updatedAt.get(strangers)).toEqual(LONG_AGO);
  });

  it("counts as used on the day its owner deletes the consent, unless its metadata document keeps that date", async () => {
    const auth = harness();
    const owner = await signIn(auth, await signedUpUser(auth), PASSWORD);
    const registered = await agreedToLongAgo(auth, owner);
    const documented = await agreedToLongAgo(auth, owner);
    const kept = await agreedToLongAgo(auth, owner);
    await database.prisma.oauthClient.update({
      where: { clientId: documented.clientId },
      data: { clientDiscoveryId: "cimd" },
    });
    const deletedAt = Date.now();

    for (const { id } of [registered, documented]) {
      expect((await owner.post("/oauth2/delete-consent", { id })).status).toBe(httpStatus.OK);
    }

    expect(await storedConsent(registered)).toBeNull();
    expect(await storedConsent(documented)).toBeNull();
    expect(await storedConsent(kept)).toEqual(kept);
    expect((await clientUpdatedAt(registered))?.getTime()).toBeGreaterThanOrEqual(deletedAt);
    expect(await clientUpdatedAt(documented)).toEqual(LONG_AGO);
    expect(await clientUpdatedAt(kept)).toEqual(LONG_AGO);
  });

  it("keeps its consent and its date when someone else asks to delete it, or its owner names no consent", async () => {
    const auth = harness();
    const owner = await signIn(auth, await signedUpUser(auth), PASSWORD);
    const stranger = await signIn(auth, await signedUpUser(auth), PASSWORD);
    const consent = await agreedToLongAgo(auth, owner);

    const strangers = await stranger.post("/oauth2/delete-consent", { id: consent.id });
    const unnamed = await owner.post("/oauth2/delete-consent", {});

    expect(strangers.status).toBe(httpStatus.UNAUTHORIZED);
    expect(unnamed.status).toBe(httpStatus.BAD_REQUEST);
    expect(await storedConsent(consent)).toEqual(consent);
    expect(await clientUpdatedAt(consent)).toEqual(LONG_AGO);
  });

  it("keeps its consent when its date cannot be written, and the deletion works on the next try", async () => {
    const auth = harness();
    const owner = await signIn(auth, await signedUpUser(auth), PASSWORD);
    const consent = await agreedToLongAgo(auth, owner);
    await database.prisma.$executeRaw`
      CREATE TRIGGER "refuse_client_update" BEFORE UPDATE ON "oauth_client"
      BEGIN SELECT RAISE(ABORT, 'refused'); END
    `;

    try {
      const failed = await owner.post("/oauth2/delete-consent", { id: consent.id });

      expect(failed.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
      expect(await storedConsent(consent)).toEqual(consent);
    } finally {
      await database.prisma.$executeRaw`DROP TRIGGER "refuse_client_update"`;
    }

    const deleted = await owner.post("/oauth2/delete-consent", { id: consent.id });

    expect(deleted.status).toBe(httpStatus.OK);
    expect(await storedConsent(consent)).toBeNull();
  });
});
