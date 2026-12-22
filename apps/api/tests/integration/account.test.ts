import { httpStatus } from "@automark/shared/constants";
import type { LoginMethodResponse, SuccessResponse } from "@automark/shared/dtos";
import type { LoginMethodBody, SetPasswordBody } from "@automark/shared/validators";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetSession, mockSetPassword, mockUnlinkAccount, mockHandler } = vi.hoisted(() => ({
  mockGetSession: vi.fn<() => Promise<unknown>>(),
  mockSetPassword: vi.fn<(args: unknown) => Promise<unknown>>(),
  mockUnlinkAccount: vi.fn<(args: unknown) => Promise<unknown>>(),
  mockHandler: vi.fn<(request: Request) => Promise<Response>>(),
}));

vi.mock("../../src/lib/auth.js", () => ({
  auth: {
    api: {
      getSession: async () => ({ headers: new Headers(), response: await mockGetSession() }),
      setPassword: mockSetPassword,
      unlinkAccount: mockUnlinkAccount,
    },
    handler: mockHandler,
  },
}));

const fetchMock = vi.fn<typeof fetch>();

const { app } = await import("../../src/app.js");
const { prisma } = await import("@automark/db");
const { env } = await import("../../src/env.js");

const passwordEmail = `account-pw-${randomUUID()}@example.com`;
const googleEmail = `account-google-${randomUUID()}@example.com`;
const plainEmail = `account-plain-${randomUUID()}@example.com`;

let passwordUserId: string;
let googleUserId: string;
let googleAccountRowId: string;
let plainUserId: string;

function authedSession(userId: string, email: string) {
  return {
    user: {
      id: userId,
      email,
      name: "Account Integration",
      emailVerified: true,
      createdAt: new Date("2026-04-01T00:00:00.000Z"),
      updatedAt: new Date("2026-04-01T00:00:00.000Z"),
      image: null,
    },
    session: {
      id: "s_1",
      userId,
      expiresAt: new Date("2099-01-01T00:00:00.000Z"),
    },
  };
}

beforeAll(async () => {
  const passwordUser = await prisma.user.create({
    data: { id: randomUUID(), email: passwordEmail, name: "Pw User", emailVerified: true },
  });
  passwordUserId = passwordUser.id;
  await prisma.account.create({
    data: {
      id: randomUUID(),
      accountId: passwordUserId,
      providerId: "credential",
      userId: passwordUserId,
      password: "hashed-password",
    },
  });

  const googleUser = await prisma.user.create({
    data: { id: randomUUID(), email: googleEmail, name: "Google User", emailVerified: true },
  });
  googleUserId = googleUser.id;
  googleAccountRowId = randomUUID();
  await prisma.account.create({
    data: {
      id: googleAccountRowId,
      accountId: `google-${randomUUID()}`,
      providerId: "google",
      userId: googleUserId,
      accessToken: "google-access-token",
      refreshToken: "google-refresh-token",
    },
  });

  const plainUser = await prisma.user.create({
    data: { id: randomUUID(), email: plainEmail, name: "Plain User", emailVerified: true },
  });
  plainUserId = plainUser.id;
});

afterAll(async () => {
  for (const userId of [passwordUserId, googleUserId, plainUserId]) {
    await prisma.account.deleteMany({ where: { userId } });
    await prisma.user.delete({ where: { id: userId } });
  }
  await prisma.$disconnect();
});

beforeEach(() => {
  vi.clearAllMocks();
  mockGetSession.mockResolvedValue(null);
  vi.stubGlobal("fetch", fetchMock);
});

describe("POST /api/login-method (integration)", () => {
  function post(body: unknown) {
    return app.request("/api/login-method", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  it("returns password when the account has a credential password", async () => {
    const res = await post({ email: passwordEmail } satisfies LoginMethodBody);

    expect(res.status).toBe(httpStatus.OK);
    const body = (await res.json()) as LoginMethodResponse;
    expect(body.data.method).toBe("password");
    expect(mockHandler).not.toHaveBeenCalled();
  });

  it("sends a magic link and returns magic_link_sent for a passwordless account", async () => {
    mockHandler.mockResolvedValueOnce(new Response(null, { status: httpStatus.OK }));

    const res = await post({ email: googleEmail });

    expect(res.status).toBe(httpStatus.OK);
    const body = (await res.json()) as LoginMethodResponse;
    expect(body.data.method).toBe("magic_link_sent");
    expect(mockHandler).toHaveBeenCalledTimes(1);
    expect(mockHandler.mock.calls[0]?.[0]?.url).toBe(`${env.BASE_URL}/api/auth/sign-in/magic-link`);
  });

  it("returns no_account for an unknown email without sending", async () => {
    const res = await post({ email: `nobody-${randomUUID()}@example.com` });

    expect(res.status).toBe(httpStatus.OK);
    const body = (await res.json()) as LoginMethodResponse;
    expect(body.data.method).toBe("no_account");
    expect(mockHandler).not.toHaveBeenCalled();
  });

  it("returns 400 for an invalid email", async () => {
    const res = await post({ email: "not-an-email" });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
  });
});

describe("POST /api/account/password/set (integration)", () => {
  const validBody: SetPasswordBody = {
    newPassword: "brand-new-password",
    confirmPassword: "brand-new-password",
  };

  function post(body: unknown) {
    return app.request("/api/account/password/set", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  it("returns 400 when the confirmation does not match", async () => {
    mockGetSession.mockResolvedValue(authedSession(googleUserId, googleEmail));

    const res = await post({ newPassword: "brand-new-password", confirmPassword: "mismatch" });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(mockSetPassword).not.toHaveBeenCalled();
  });

  it("sets a password through Better Auth for a passwordless user", async () => {
    mockGetSession.mockResolvedValue(authedSession(googleUserId, googleEmail));
    mockSetPassword.mockResolvedValueOnce(undefined);

    const res = await post(validBody);

    expect(res.status).toBe(httpStatus.OK);
    const body = (await res.json()) as SuccessResponse;
    expect(body.success).toBe(true);
    expect(mockSetPassword).toHaveBeenCalledWith(
      expect.objectContaining({ body: { newPassword: "brand-new-password" } }),
    );
  });

  it("returns 409 when the user already has a password", async () => {
    mockGetSession.mockResolvedValue(authedSession(passwordUserId, passwordEmail));

    const res = await post(validBody);

    expect(res.status).toBe(httpStatus.CONFLICT);
    expect(mockSetPassword).not.toHaveBeenCalled();
  });
});

describe("POST /api/account/google/disconnect (integration)", () => {
  function post() {
    return app.request("/api/account/google/disconnect", { method: "POST" });
  }

  it("returns 404 when the user has no linked Google account", async () => {
    mockGetSession.mockResolvedValue(authedSession(plainUserId, plainEmail));

    const res = await post();

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(mockUnlinkAccount).not.toHaveBeenCalled();
  });

  it("revokes the upstream token and unlinks when a Google account is linked", async () => {
    mockGetSession.mockResolvedValue(authedSession(googleUserId, googleEmail));
    fetchMock.mockResolvedValueOnce(new Response(null, { status: httpStatus.OK }));
    mockUnlinkAccount.mockResolvedValueOnce(undefined);

    const res = await post();

    expect(res.status).toBe(httpStatus.OK);
    const body = (await res.json()) as SuccessResponse;
    expect(body.success).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://oauth2.googleapis.com/revoke");
    expect(mockUnlinkAccount).toHaveBeenCalledWith(
      expect.objectContaining({ body: { accountId: googleAccountRowId } }),
    );
  });
});
