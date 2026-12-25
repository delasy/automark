import { httpStatus } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { settleBackgroundWork } from "../helpers/cloudflare-workers.js";
import { installFetchRoutes, routeFetch } from "../helpers/fetch-routes.js";
import { fakePosthogIngest, type PosthogIngest } from "../helpers/posthog-ingest.js";

const { mockReportError } = vi.hoisted(() => {
  process.env.POSTHOG_KEY = "phc_signupIntegrationToken";
  process.env.GOOGLE_OAUTH_CLIENT_ID = "signup-google-client";
  process.env.GOOGLE_OAUTH_CLIENT_SECRET = "signup-google-secret";

  return { mockReportError: vi.fn() };
});

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
}));

const { app } = await import("../../src/app.js");
const { prisma } = await import("@huglead/db");
const { derivedUuid } = await import("../../src/lib/idempotency.js");

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const TEST_EMAIL_DOMAIN = "@posthog-signup.test";
const PASSWORD = "password123";

const signUpResponseSchema = z.object({
  token: z.string(),
  user: z.object({ id: z.string(), email: z.string(), name: z.string() }),
});

type SignUpResponse = z.infer<typeof signUpResponseSchema>;

const socialSignInResponseSchema = z.object({ url: z.url(), redirect: z.boolean() });

let ingest: PosthogIngest;
let inviterId: string;
let organizationId: string;

const createdEmails = new Set<string>();

function makeEmail(): string {
  const email = `signup-${randomUUID()}${TEST_EMAIL_DOMAIN}`;
  createdEmails.add(email);
  return email;
}

async function signUp(email: string, name = "PostHog Signup"): Promise<Response> {
  return app.request("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: PASSWORD, name }),
  });
}

async function signUpAndRead(email: string, name?: string): Promise<SignUpResponse> {
  const res = await signUp(email, name);

  expect(res.status).toBe(httpStatus.OK);
  return signUpResponseSchema.parse(await res.json());
}

function base64Url(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function googleIdToken(email: string, name: string): string {
  return [
    base64Url({ alg: "RS256", kid: "test", typ: "JWT" }),
    base64Url({
      iss: "https://accounts.google.com",
      sub: `google-${randomUUID()}`,
      email,
      email_verified: true,
      name,
    }),
    "signature",
  ].join(".");
}

function cookieHeader(res: Response): string {
  return res.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

async function signUpWithGoogle(email: string, name: string): Promise<Response> {
  routeFetch(GOOGLE_TOKEN_URL, async () =>
    Response.json({
      access_token: "google-access-token",
      expires_in: 3600,
      id_token: googleIdToken(email, name),
      scope: "openid email profile",
      token_type: "Bearer",
    }),
  );

  const start = await app.request("/api/auth/sign-in/social", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ provider: "google", callbackURL: "/dashboard", requestSignUp: true }),
  });

  expect(start.status).toBe(httpStatus.OK);

  const { url } = socialSignInResponseSchema.parse(await start.json());
  const state = new URL(url).searchParams.get("state") ?? "";

  return app.request(
    `/api/auth/callback/google?code=google-code&state=${encodeURIComponent(state)}`,
    { headers: { cookie: cookieHeader(start) } },
  );
}

beforeAll(async () => {
  const inviter = await prisma.user.create({
    data: {
      id: randomUUID(),
      email: `inviter-${randomUUID()}${TEST_EMAIL_DOMAIN}`,
      name: "Inviter",
      emailVerified: true,
    },
  });
  inviterId = inviter.id;

  const organization = await prisma.organization.create({
    data: {
      name: "PostHog Invite Organization",
      slug: `ph${randomUUID().slice(0, 8)}`,
      members: { create: [{ userId: inviterId, role: "owner" }] },
    },
  });
  organizationId = organization.id;
});

beforeEach(() => {
  vi.clearAllMocks();
  installFetchRoutes();
  ingest = fakePosthogIngest();
});

afterEach(async () => {
  await settleBackgroundWork();
  vi.unstubAllGlobals();
  await prisma.organizationInvite.deleteMany({ where: { organizationId } });

  for (const email of createdEmails) {
    const user = await prisma.user.findFirst({ where: { email } });

    if (user) {
      await prisma.session.deleteMany({ where: { userId: user.id } });
      await prisma.account.deleteMany({ where: { userId: user.id } });
      await prisma.user.delete({ where: { id: user.id } });
    }
  }

  createdEmails.clear();
});

afterAll(async () => {
  await prisma.organizationMember.deleteMany({ where: { organizationId } });
  await prisma.organization.deleteMany({ where: { id: organizationId } });
  await prisma.user.deleteMany({ where: { id: inviterId } });
  await prisma.$disconnect();
});

describe("POST /api/auth/sign-up/email reports user_signed_up (integration)", () => {
  it("sends one user_signed_up with the new user's id as the distinct id", async () => {
    const { user } = await signUpAndRead(makeEmail());
    await settleBackgroundWork();

    expect(ingest.named("user_signed_up")).toHaveLength(1);
    expect(ingest.named("user_signed_up")[0]).toMatchObject({
      api_key: "phc_signupIntegrationToken",
      distinct_id: user.id,
    });
  });

  it("names an email signup with no pending invite as method email, not invited", async () => {
    await signUpAndRead(makeEmail());
    await settleBackgroundWork();

    expect(ingest.named("user_signed_up")[0]?.properties).toMatchObject({
      method: "email",
      invited: false,
    });
  });

  it("sets the person's email and name", async () => {
    const email = makeEmail();

    await signUpAndRead(email, "Ada Lovelace");
    await settleBackgroundWork();

    expect(ingest.named("user_signed_up")[0]?.properties).toMatchObject({
      $set: { email, name: "Ada Lovelace" },
    });
  });

  it("derives the event uuid from the user id and stamps it with the account's creation", async () => {
    const { user } = await signUpAndRead(makeEmail());
    await settleBackgroundWork();

    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(ingest.named("user_signed_up")[0]).toMatchObject({
      uuid: derivedUuid("user_signed_up", user.id),
      timestamp: row.createdAt.toISOString(),
    });
  });

  it("flags a signup whose email has a pending organization invite as invited", async () => {
    const email = makeEmail();
    await prisma.organizationInvite.create({
      data: {
        organizationId,
        email,
        role: "member",
        token: `tok-${randomUUID()}`,
        invitedById: inviterId,
        expiresAt: new Date("2099-01-01T00:00:00.000Z"),
      },
    });

    await signUpAndRead(email);
    await settleBackgroundWork();

    expect(ingest.named("user_signed_up")[0]?.properties).toMatchObject({ invited: true });
  });

  it("does not count an invite that was already accepted", async () => {
    const email = makeEmail();
    await prisma.organizationInvite.create({
      data: {
        organizationId,
        email,
        role: "member",
        token: `tok-${randomUUID()}`,
        invitedById: inviterId,
        expiresAt: new Date("2099-01-01T00:00:00.000Z"),
        acceptedAt: new Date("2026-07-01T00:00:00.000Z"),
      },
    });

    await signUpAndRead(email);
    await settleBackgroundWork();

    expect(ingest.named("user_signed_up")[0]?.properties).toMatchObject({ invited: false });
  });

  it("sends nothing for a signup Better Auth rejects", async () => {
    const email = makeEmail();
    await signUpAndRead(email);
    await settleBackgroundWork();

    const duplicate = await signUp(email);
    await settleBackgroundWork();

    expect(duplicate.status).toBe(httpStatus.UNPROCESSABLE_CONTENT);
    expect(ingest.named("user_signed_up")).toHaveLength(1);
  });

  it("answers the signup without waiting for PostHog", async () => {
    const { promise: posthogHangs, resolve: releasePosthog } = Promise.withResolvers<Response>();
    ingest.answerWith(() => posthogHangs);

    const res = await signUp(makeEmail());

    expect(res.status).toBe(httpStatus.OK);
    releasePosthog(Response.json({ status: "Ok" }));
  });

  it("answers the signup exactly as before when PostHog fails", async () => {
    ingest.answerWith(async () => new Response(null, { status: httpStatus.SERVICE_UNAVAILABLE }));
    const email = makeEmail();

    const res = await signUp(email, "Failing PostHog");
    await settleBackgroundWork();

    expect(res.status).toBe(httpStatus.OK);
    expect(signUpResponseSchema.parse(await res.json()).user).toMatchObject({
      email,
      name: "Failing PostHog",
    });
  });

  it("reports a PostHog failure to error tracking without the user id or email", async () => {
    ingest.answerWith(async () => new Response(null, { status: httpStatus.SERVICE_UNAVAILABLE }));
    const email = makeEmail();

    const { user } = await signUpAndRead(email);
    await settleBackgroundWork();

    expect(mockReportError).toHaveBeenCalledWith(
      expect.objectContaining({ message: "PostHog capture answered HTTP 503" }),
      { extra: { phase: "posthog_capture", event: "user_signed_up" } },
    );
    const reported = JSON.stringify(mockReportError.mock.calls);
    expect(reported).not.toContain(user.id);
    expect(reported).not.toContain(email);
  });
});

describe("GET /api/auth/callback/google reports user_signed_up (integration)", () => {
  it("sends one user_signed_up with method google for a Google signup", async () => {
    const email = makeEmail();

    const res = await signUpWithGoogle(email, "Grace Hopper");
    await settleBackgroundWork();

    expect(res.status).toBe(httpStatus.FOUND);
    const user = await prisma.user.findFirstOrThrow({ where: { email } });
    expect(ingest.named("user_signed_up")).toHaveLength(1);
    expect(ingest.named("user_signed_up")[0]).toMatchObject({
      distinct_id: user.id,
      properties: {
        method: "google",
        invited: false,
        $set: { email, name: "Grace Hopper" },
      },
    });
  });
});
