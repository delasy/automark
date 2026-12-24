import { httpStatus } from "@huglead/shared/constants";
import type { ChangeEmailBody, LoginMethodBody } from "@huglead/shared/validators";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { settleBackgroundWork } from "../helpers/cloudflare-workers.js";
import { captureConsoleLines, loggedLines } from "../helpers/console-lines.js";
import { installFetchRoutes } from "../helpers/fetch-routes.js";
import { fakePosthogIngest } from "../helpers/posthog-ingest.js";

const { app } = await import("../../src/app.js");
const { prisma } = await import("@huglead/db");
const { emailService } = await import("../../src/services/email.service.js");
const { magicLinkSendThrottle } = await import("../../src/lib/magic-link-throttle.js");
const { changeEmailVerificationThrottle } = await import("../../src/lib/change-email-throttle.js");
const { auth } = await import("../../src/lib/auth.js");
const { env } = await import("../../src/env.js");

const TEST_EMAIL_DOMAIN = "@auth-integration.test";

interface SignUpBody {
  email: string;
  password: string;
  name: string;
}

interface RequestPasswordResetBody {
  email: string;
}

const signUpResponseSchema = z.object({
  token: z.string(),
  user: z.object({
    id: z.string(),
    email: z.string(),
    name: z.string(),
    emailVerified: z.boolean(),
  }),
});

const neutralResetResponseSchema = z.object({
  status: z.literal(true),
  message: z.string(),
});

function makeEmail(): string {
  return `auth-${randomUUID()}${TEST_EMAIL_DOMAIN}`;
}

async function signUp(body: SignUpBody): Promise<Response> {
  return app.request("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function requestPasswordReset(body: RequestPasswordResetBody): Promise<Response> {
  return app.request("/api/auth/request-password-reset", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function signInMagicLink(email: string): Promise<Response> {
  return auth.handler(
    new Request(`${env.BASE_URL}/api/auth/sign-in/magic-link`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, callbackURL: "/dashboard" }),
    }),
  );
}

function sessionCookie(res: Response): string {
  return res.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .join("; ");
}

async function changeEmail(cookie: string, newEmail: string): Promise<Response> {
  return app.request("/api/auth/change-email", {
    method: "POST",
    headers: { "content-type": "application/json", cookie, Origin: env.APP_URL },
    body: JSON.stringify({ newEmail } satisfies ChangeEmailBody),
  });
}

function stubSingleSendPerEmailThrottle(): void {
  const acquired = new Set<string>();

  vi.spyOn(magicLinkSendThrottle, "tryAcquire").mockImplementation(async (email) => {
    if (acquired.has(email)) {
      return false;
    }

    acquired.add(email);
    return true;
  });
}

const createdEmails = new Set<string>();

function trackEmail(email: string): string {
  createdEmails.add(email);
  return email;
}

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();

  for (const email of createdEmails) {
    const user = await prisma.user.findFirst({ where: { email } });

    if (user) {
      await prisma.session.deleteMany({ where: { userId: user.id } });
      await prisma.account.deleteMany({ where: { userId: user.id } });
      await prisma.user.delete({ where: { id: user.id } });
    }
  }

  await prisma.verification.deleteMany({});
  createdEmails.clear();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("auth routes (integration)", () => {
  it("GET /api/auth/get-session returns 200 for an unauthenticated request", async () => {
    const res = await app.request("/api/auth/get-session");
    expect(res.status).toBe(httpStatus.OK);
  });

  it("POST /api/auth/sign-up/email opens self-serve signup and auto-signs the user in", async () => {
    const email = trackEmail(makeEmail());
    const res = await signUp({ email, password: "password123", name: "Auth Integration" });

    expect(res.status).toBe(httpStatus.OK);

    const body = signUpResponseSchema.parse(await res.json());
    expect(body.user.email).toBe(email);
    expect(body.user.emailVerified).toBe(true);
    expect(res.headers.get("set-cookie")).toContain("better-auth.session_token");
  });

  it("logs the signed-in user's id on a password sign-in's request line, never the email or password", async () => {
    const email = trackEmail(makeEmail());
    const password = "password-for-the-line";
    expect((await signUp({ email, password, name: "Line Integration" })).status).toBe(
      httpStatus.OK,
    );
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    let res = new Response();

    const lines = await captureConsoleLines(async () => {
      res = await app.request("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
    });

    expect(res.status).toBe(httpStatus.OK);
    expect(loggedLines(lines, "request")).toEqual([
      expect.objectContaining({
        requestId: res.headers.get("X-Request-Id"),
        path: "/api/auth/sign-in/email",
        status: httpStatus.OK,
        userId: user.id,
      }),
    ]);
    expect(lines.join("\n")).not.toContain(email);
    expect(lines.join("\n")).not.toContain(password);
  });

  it("logs no user on a refused sign-in's request line", async () => {
    let res = new Response();

    const lines = await captureConsoleLines(async () => {
      res = await app.request("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: makeEmail(), password: "wrong-password" }),
      });
    });

    expect(res.status).toBe(httpStatus.UNAUTHORIZED);
    const [line, ...rest] = loggedLines(lines, "request");
    expect(rest).toEqual([]);
    expect(line).toMatchObject({
      path: "/api/auth/sign-in/email",
      status: httpStatus.UNAUTHORIZED,
    });
    expect(line).not.toHaveProperty("userId");
  });

  it("POST /api/auth/sign-up/email succeeds without a captcha token because E2E bypasses Turnstile", async () => {
    const email = trackEmail(makeEmail());

    const res = await signUp({ email, password: "password123", name: "Auth Integration" });

    expect(res.status).toBe(httpStatus.OK);
  });

  it("POST /api/auth/sign-up/email rejects a duplicate email with 422", async () => {
    const email = trackEmail(makeEmail());

    const first = await signUp({ email, password: "password123", name: "Auth Integration" });
    expect(first.status).toBe(httpStatus.OK);

    const second = await signUp({ email, password: "password123", name: "Auth Integration" });
    expect(second.status).toBe(httpStatus.UNPROCESSABLE_CONTENT);
  });

  it("POST /api/auth/sign-up/email sends nothing to PostHog while POSTHOG_KEY is unset", async () => {
    installFetchRoutes();
    const ingest = fakePosthogIngest();
    const email = trackEmail(makeEmail());

    const res = await signUp({ email, password: "password123", name: "Auth Integration" });
    await settleBackgroundWork();

    expect(res.status).toBe(httpStatus.OK);
    expect(ingest.captures).toEqual([]);
  });

  it("POST /api/auth/delete-user answers 404 and keeps the account, since deletion goes through support", async () => {
    const email = trackEmail(makeEmail());
    const signedUp = await signUp({ email, password: "password123", name: "Auth Integration" });
    const cookie = sessionCookie(signedUp);

    const res = await app.request("/api/auth/delete-user", {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ password: "password123" }),
    });

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(await prisma.user.findFirst({ where: { email } })).toMatchObject({ email });
  });

  it("POST /api/auth/request-password-reset returns a neutral 200 for an existing email", async () => {
    const email = trackEmail(makeEmail());

    const signed = await signUp({ email, password: "password123", name: "Auth Integration" });
    expect(signed.status).toBe(httpStatus.OK);

    const res = await requestPasswordReset({ email });

    expect(res.status).toBe(httpStatus.OK);
    expect(neutralResetResponseSchema.parse(await res.json()).status).toBe(true);
  });

  it("POST /api/auth/request-password-reset returns the same neutral 200 for an unknown email so existence never leaks", async () => {
    const res = await requestPasswordReset({
      email: `unknown-${randomUUID()}${TEST_EMAIL_DOMAIN}`,
    });

    expect(res.status).toBe(httpStatus.OK);
    expect(neutralResetResponseSchema.parse(await res.json()).status).toBe(true);
  });

  it("POST /api/auth/request-password-reset needs no captcha token because E2E bypasses Turnstile", async () => {
    const email = trackEmail(makeEmail());
    await signUp({ email, password: "password123", name: "Auth Integration" });

    const res = await requestPasswordReset({ email });

    expect(res.status).toBe(httpStatus.OK);
  });

  it("rejects an oversized body to an /api/auth/* route with 413 (body limit covers auth)", async () => {
    const oversized = "x".repeat(256 * 1024 + 1);

    const res = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: makeEmail(), password: oversized }),
    });

    expect(res.status).toBe(httpStatus.CONTENT_TOO_LARGE);
  });

  it("accepts a just-under-256KB body to the same /api/auth/* route the 413 test rejects (probes the boundary)", async () => {
    const email = makeEmail();
    const envelope = JSON.stringify({ email, password: "" });
    const password = "x".repeat(256 * 1024 - envelope.length - 1);
    const body = JSON.stringify({ email, password });
    expect(body.length).toBe(256 * 1024 - 1);
    expect(body.length).toBeLessThan(256 * 1024);

    const res = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });

    expect(res.status).not.toBe(httpStatus.CONTENT_TOO_LARGE);
    expect(res.status).toBeGreaterThanOrEqual(httpStatus.BAD_REQUEST);
    expect(res.status).toBeLessThan(httpStatus.INTERNAL_SERVER_ERROR);
  });
});

describe("the public magic-link send (integration)", () => {
  it("is closed, so every link is asked for through /api/login-method", async () => {
    const sendMagicLink = vi.spyOn(emailService, "sendMagicLink").mockResolvedValue(undefined);

    const res = await app.request("/api/auth/sign-in/magic-link", {
      method: "POST",
      headers: { "content-type": "application/json", Origin: env.APP_URL },
      body: JSON.stringify({ email: makeEmail(), callbackURL: `${env.BASE_URL}/api/auth/ok` }),
    });

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(sendMagicLink).not.toHaveBeenCalled();
  });
});

describe("magic-link send throttle", () => {
  it("sends only once when the same email is requested twice in one window", async () => {
    const email = makeEmail();
    const sendMagicLink = vi.spyOn(emailService, "sendMagicLink").mockResolvedValue(undefined);
    stubSingleSendPerEmailThrottle();

    const first = await signInMagicLink(email);
    const second = await signInMagicLink(email);
    await settleBackgroundWork();

    expect(first.status).toBe(httpStatus.OK);
    expect(second.status).toBe(httpStatus.OK);
    expect(magicLinkSendThrottle.tryAcquire).toHaveBeenCalledWith(email);
    expect(sendMagicLink).toHaveBeenCalledTimes(1);
    expect(sendMagicLink).toHaveBeenCalledWith(email, expect.any(String));
  });

  it("answers a throttled request identically to an accepted one so it never becomes an enumeration oracle", async () => {
    const email = makeEmail();
    vi.spyOn(emailService, "sendMagicLink").mockResolvedValue(undefined);
    stubSingleSendPerEmailThrottle();

    const accepted = await signInMagicLink(email);
    const throttled = await signInMagicLink(email);

    expect(throttled.status).toBe(accepted.status);
    expect(await throttled.text()).toBe(await accepted.text());
  });

  it("still sends for a different email in the same window because the bucket is keyed per email", async () => {
    const sendMagicLink = vi.spyOn(emailService, "sendMagicLink").mockResolvedValue(undefined);
    stubSingleSendPerEmailThrottle();

    const victim = makeEmail();
    const other = makeEmail();

    await signInMagicLink(victim);
    await signInMagicLink(victim);
    await signInMagicLink(other);
    await settleBackgroundWork();

    expect(sendMagicLink).toHaveBeenCalledTimes(2);
    expect(sendMagicLink).toHaveBeenNthCalledWith(1, victim, expect.any(String));
    expect(sendMagicLink).toHaveBeenNthCalledWith(2, other, expect.any(String));
  });
});

describe("login links asked for by several visitors (integration)", () => {
  const VISITOR_TRIES = 10;

  async function limitVisitors(enabled: boolean): Promise<void> {
    (await auth.$context).rateLimit.enabled = enabled;
  }

  async function passwordlessUser(): Promise<string> {
    const email = trackEmail(makeEmail());
    await prisma.user.create({
      data: { id: randomUUID(), name: "Link Only", email, emailVerified: true },
    });

    return email;
  }

  async function askForLink(email: string, address: string): Promise<void> {
    await app.request("/api/login-method", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": address },
      body: JSON.stringify({ email } satisfies LoginMethodBody),
    });
    await settleBackgroundWork();
  }

  beforeEach(async () => limitVisitors(true));

  afterEach(async () => limitVisitors(false));

  it("run out for the one who asks too often and still reach another", async () => {
    const [busy, other] = [await passwordlessUser(), await passwordlessUser()];
    const sendMagicLink = vi.spyOn(emailService, "sendMagicLink").mockResolvedValue(undefined);
    vi.spyOn(magicLinkSendThrottle, "tryAcquire").mockResolvedValue(true);

    for (let asked = 0; asked < VISITOR_TRIES; asked += 1) {
      await askForLink(busy, "203.0.113.7");
    }

    expect(sendMagicLink.mock.calls.length).toBeLessThan(VISITOR_TRIES);
    await askForLink(other, "203.0.113.8");
    expect(sendMagicLink).toHaveBeenLastCalledWith(other, expect.any(String));
  });
});

describe("change-email new-address link throttle (integration)", () => {
  it("sends an unverified account's new-address links, which skip approval, only while that account's own bucket allows", async () => {
    const email = trackEmail(makeEmail());
    expect((await signUp({ email, password: "password123", name: "Unverified" })).status).toBe(
      httpStatus.OK,
    );
    const user = await prisma.user.update({ where: { email }, data: { emailVerified: false } });
    const signedIn = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: "password123" }),
    });
    const sendLink = vi
      .spyOn(emailService, "sendChangeEmailVerification")
      .mockResolvedValue(undefined);
    const charged = new Set<string>();
    const tryAcquire = vi
      .spyOn(changeEmailVerificationThrottle, "tryAcquire")
      .mockImplementation(async (userId) => {
        const allowed = !charged.has(userId);
        charged.add(userId);
        return allowed;
      });
    const first = makeEmail();

    const answers = [
      await changeEmail(sessionCookie(signedIn), first),
      await changeEmail(sessionCookie(signedIn), makeEmail()),
    ];
    await settleBackgroundWork();

    expect(signedIn.status).toBe(httpStatus.OK);
    expect(answers.map((res) => res.status)).toEqual([200, 200]);
    expect(tryAcquire.mock.calls).toEqual([[user.id], [user.id]]);
    expect(sendLink).toHaveBeenCalledExactlyOnceWith(first, expect.any(String));
  });
});

describe("a login link asked for from a page the user was sent away from (integration)", () => {
  it("signs in and lands back on that page with its query, and once used sends the user to login still carrying it", async () => {
    const email = trackEmail(makeEmail());
    expect((await signUp({ email, password: "password123", name: "Return Path" })).status).toBe(
      httpStatus.OK,
    );
    await prisma.account.updateMany({
      where: { providerId: "credential", user: { email } },
      data: { password: null },
    });
    const sendMagicLink = vi.spyOn(emailService, "sendMagicLink").mockResolvedValue(undefined);
    vi.spyOn(magicLinkSendThrottle, "tryAcquire").mockResolvedValue(true);

    const asked = await app.request("/api/login-method", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email,
        returnPath: "/account?email-changed=1",
      } satisfies LoginMethodBody),
    });
    await settleBackgroundWork();
    const link = sendMagicLink.mock.calls[0]?.[1];

    expect(asked.status).toBe(httpStatus.OK);
    expect(link).toEqual(expect.stringContaining("/api/auth/magic-link/verify"));
    const res = await app.request(link ?? "");

    expect(res.status).toBe(httpStatus.FOUND);
    expect(res.headers.get("location")).toBe(`${env.APP_URL}/account?email-changed=1`);
    expect(res.headers.get("set-cookie")).toContain("session_token");

    const reused = await app.request(link ?? "");
    const login = new URL(reused.headers.get("location") ?? "", env.APP_URL);

    expect(reused.status).toBe(httpStatus.FOUND);
    expect(`${login.origin}${login.pathname}`).toBe(`${env.APP_URL}/login`);
    expect(login.searchParams.get("next")).toBe("/account?email-changed=1");
  });
});
