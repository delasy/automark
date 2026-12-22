import type { Account, PrismaClient, User } from "@automark/db";
import { httpStatus, routes } from "@automark/shared/constants";
import { postSignInPath, withReturnPath } from "@automark/shared/utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

type UserWithAccounts = User & {
  accounts: Array<Pick<Account, "providerId" | "password">>;
};

const {
  mockPrisma,
  mockHandler,
  mockSetPassword,
  mockUnlinkAccount,
  mockRevokeGoogleToken,
  mockReportError,
} = await vi.hoisted(async () => {
  const { mockDeep } = await import("vitest-mock-extended");
  return {
    mockPrisma: mockDeep<PrismaClient>(),
    mockHandler: vi.fn<(request: Request) => Promise<Response>>(),
    mockSetPassword: vi.fn<(args: unknown) => Promise<unknown>>(),
    mockUnlinkAccount: vi.fn<(args: unknown) => Promise<unknown>>(),
    mockRevokeGoogleToken: vi.fn<(token: string) => Promise<void>>(),
    mockReportError: vi.fn(),
  };
});

vi.mock("@automark/db", () => ({ prisma: mockPrisma }));

vi.mock("../../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
}));

vi.mock("../../../src/env.js", () => ({
  env: { BASE_URL: "https://api.automark.example", APP_URL: "https://automark.example" },
}));

vi.mock("../../../src/lib/auth-google-revoke.js", () => ({
  revokeGoogleToken: mockRevokeGoogleToken,
}));

vi.mock("../../../src/lib/auth.js", () => ({
  auth: {
    handler: mockHandler,
    api: { setPassword: mockSetPassword, unlinkAccount: mockUnlinkAccount },
  },
}));

const { AccountService } = await import("../../../src/services/account.service.js");

const TIMESTAMP = new Date("2026-04-01T00:00:00.000Z");

function makeUser(overrides: Partial<UserWithAccounts> = {}): UserWithAccounts {
  return {
    id: "u_1",
    name: "Alice",
    email: "alice@automark.com",
    emailVerified: true,
    image: null,
    lastTeamId: null,
    paddleCustomerId: null,
    trialUsedAt: null,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    accounts: [],
    ...overrides,
  };
}

function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: "acc_1",
    accountId: "acc_1",
    providerId: "google",
    userId: "u_1",
    accessToken: null,
    refreshToken: null,
    idToken: null,
    accessTokenExpiresAt: null,
    refreshTokenExpiresAt: null,
    scope: null,
    password: null,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("AccountService.resolveLoginMethod", () => {
  it("sends a magic link and returns magic_link_sent when the user has no password", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce(
      makeUser({ accounts: [{ providerId: "google", password: null }] }),
    );
    mockHandler.mockResolvedValueOnce(new Response(null, { status: httpStatus.OK }));

    const result = await new AccountService().resolveLoginMethod(
      "alice@automark.com",
      new Headers(),
    );

    expect(result).toBe("magic_link_sent");
    expect(mockHandler).toHaveBeenCalledTimes(1);

    const request = mockHandler.mock.calls[0]?.[0];
    expect(request?.url).toBe("https://api.automark.example/api/auth/sign-in/magic-link");
    expect(request?.method).toBe("POST");
    expect(request?.headers.get("content-type")).toBe("application/json");
    expect(await request?.text()).toBe(
      JSON.stringify({
        email: "alice@automark.com",
        callbackURL: `https://automark.example${routes.dashboard}`,
        errorCallbackURL: `https://automark.example${routes.login}`,
      }),
    );
  });

  it("treats a credential account whose password is null as having no password", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce(
      makeUser({ accounts: [{ providerId: "credential", password: null }] }),
    );
    mockHandler.mockResolvedValueOnce(new Response(null, { status: httpStatus.OK }));

    const result = await new AccountService().resolveLoginMethod(
      "alice@automark.com",
      new Headers(),
    );

    expect(result).toBe("magic_link_sent");
    expect(mockHandler).toHaveBeenCalledTimes(1);
  });

  it("reports a non-ok magic-link response to error tracking but still returns magic_link_sent", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce(makeUser({ accounts: [] }));
    mockHandler.mockResolvedValueOnce(
      new Response(null, { status: httpStatus.INTERNAL_SERVER_ERROR }),
    );

    const result = await new AccountService().resolveLoginMethod(
      "alice@automark.com",
      new Headers(),
    );

    expect(result).toBe("magic_link_sent");

    await vi.waitFor(() =>
      expect(mockReportError).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({ extra: expect.objectContaining({ stage: "magic-link-send" }) }),
      ),
    );
  });

  it("reports a magic-link transport error to error tracking but still returns magic_link_sent", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce(makeUser({ accounts: [] }));
    mockHandler.mockRejectedValueOnce(new Error("network down"));

    const result = await new AccountService().resolveLoginMethod(
      "alice@automark.com",
      new Headers(),
    );

    expect(result).toBe("magic_link_sent");
    await vi.waitFor(() => expect(mockReportError).toHaveBeenCalledTimes(1));
  });

  it("carries a return path into the link's callback and error callback", async () => {
    const returnPath = "/teams/alpha/billing";
    mockPrisma.user.findUnique.mockResolvedValueOnce(makeUser({ accounts: [] }));
    mockHandler.mockResolvedValueOnce(new Response(null, { status: httpStatus.OK }));

    await new AccountService().resolveLoginMethod("alice@automark.com", new Headers(), returnPath);

    expect(JSON.parse((await mockHandler.mock.calls[0]?.[0]?.text()) ?? "")).toEqual({
      email: "alice@automark.com",
      callbackURL: `https://automark.example${postSignInPath(returnPath)}`,
      errorCallbackURL: `https://automark.example${withReturnPath(routes.login, returnPath)}`,
    });
  });

  it("forwards the request cookies to the magic-link handler without a content-length", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce(makeUser({ accounts: [] }));
    mockHandler.mockResolvedValueOnce(new Response(null, { status: httpStatus.OK }));

    const requestHeaders = new Headers({ cookie: "session=abc", "content-length": "10" });
    await new AccountService().resolveLoginMethod("alice@automark.com", requestHeaders);

    const forwarded = mockHandler.mock.calls[0]?.[0]?.headers;
    expect(forwarded?.get("cookie")).toBe("session=abc");
    expect(forwarded?.get("content-length")).toBeNull();
  });
});

describe("AccountService.disconnectGoogle", () => {
  it("revokes each linked Google account's refresh token and unlinks it by its local account id", async () => {
    mockPrisma.account.findMany.mockResolvedValueOnce([
      makeAccount({
        id: "acc_1",
        accountId: "google-sub-1",
        accessToken: "at_1",
        refreshToken: "rt_1",
      }),
      makeAccount({
        id: "acc_2",
        accountId: "google-sub-2",
        accessToken: "at_2",
        refreshToken: "rt_2",
      }),
    ]);
    const headers = new Headers();

    await new AccountService().disconnectGoogle("u_1", headers);

    expect(mockRevokeGoogleToken.mock.calls).toEqual([["rt_1"], ["rt_2"]]);
    expect(mockUnlinkAccount).toHaveBeenCalledTimes(2);
    expect(mockUnlinkAccount).toHaveBeenNthCalledWith(1, { body: { accountId: "acc_1" }, headers });
    expect(mockUnlinkAccount).toHaveBeenNthCalledWith(2, { body: { accountId: "acc_2" }, headers });
  });

  it("falls back to the access token when there is no refresh token", async () => {
    mockPrisma.account.findMany.mockResolvedValueOnce([
      makeAccount({ id: "acc_1", accessToken: "at", refreshToken: null }),
    ]);

    await new AccountService().disconnectGoogle("u_1", new Headers());

    expect(mockRevokeGoogleToken).toHaveBeenCalledWith("at");
    expect(mockUnlinkAccount).toHaveBeenCalledTimes(1);
  });

  it("skips revocation for an account with no stored tokens but still unlinks", async () => {
    mockPrisma.account.findMany.mockResolvedValueOnce([
      makeAccount({ id: "acc_1", accessToken: null, refreshToken: null }),
    ]);

    await new AccountService().disconnectGoogle("u_1", new Headers());

    expect(mockRevokeGoogleToken).not.toHaveBeenCalled();
    expect(mockUnlinkAccount).toHaveBeenCalledTimes(1);
  });

  it("reports a revoke failure to error tracking and still unlinks", async () => {
    mockPrisma.account.findMany.mockResolvedValueOnce([
      makeAccount({ id: "acc_1", accessToken: "at", refreshToken: "rt" }),
    ]);
    mockRevokeGoogleToken.mockRejectedValueOnce(new Error("google down"));

    await new AccountService().disconnectGoogle("u_1", new Headers());

    expect(mockReportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        extra: expect.objectContaining({ stage: "google-disconnect-revoke", accountId: "acc_1" }),
      }),
    );
    expect(mockUnlinkAccount).toHaveBeenCalledTimes(1);
  });
});
