import type { AuthConfig, UserCreatedParams } from "@automark/auth";
import type { PrismaClient } from "@automark/db";
import type { ServerAnalyticsEventName } from "@automark/shared/constants";
import { ErrorScope } from "@automark/shared/error-tracking";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { derivedUuid } from "../../../src/lib/idempotency.js";
import type { PosthogCapture, ResolvePosthogCapture } from "../../../src/lib/posthog.js";
import { settleBackgroundWork } from "../../helpers/cloudflare-workers.js";

type CapturePosthogEvent = (
  event: ServerAnalyticsEventName,
  resolve: ResolvePosthogCapture<ServerAnalyticsEventName>,
) => void;

const TIMESTAMP = new Date("2026-04-01T00:00:00.000Z");

const { mockAuthHandler } = vi.hoisted(() => ({
  mockAuthHandler: vi.fn<(request: Request) => Promise<Response>>(),
}));

const {
  mockCreateAuth,
  mockSendEmailVerification,
  mockSendChangeEmailConfirmation,
  mockSendChangeEmailVerification,
  mockSendEmailChanged,
  mockSendPasswordReset,
  mockSendPasswordChanged,
  mockSendMagicLink,
  mockTryAcquire,
  mockChangeEmailConfirmationTryAcquire,
  mockChangeEmailVerificationTryAcquire,
  mockStoreFromExternalUrl,
  mockPrisma,
  mockCaptureException,
  mockHasUnexpiredPendingForEmail,
  mockCapturePosthogEvent,
  configState,
} = await vi.hoisted(async () => {
  const { mockDeep } = await import("vitest-mock-extended");
  return {
    mockCreateAuth: vi.fn<(config: AuthConfig) => unknown>(() => ({
      handler: mockAuthHandler,
      $context: Promise.resolve({}),
    })),
    mockSendEmailVerification: vi.fn<() => Promise<void>>(),
    mockSendChangeEmailConfirmation: vi.fn<() => Promise<void>>(),
    mockSendChangeEmailVerification: vi.fn<() => Promise<void>>(),
    mockSendEmailChanged: vi.fn<() => Promise<void>>(),
    mockSendPasswordReset: vi.fn<() => Promise<void>>(),
    mockSendPasswordChanged: vi.fn<() => Promise<void>>(),
    mockSendMagicLink: vi.fn<() => Promise<void>>(),
    mockTryAcquire: vi.fn<(email: string) => Promise<boolean>>(),
    mockChangeEmailConfirmationTryAcquire: vi.fn<(userId: string) => Promise<boolean>>(),
    mockChangeEmailVerificationTryAcquire: vi.fn<(userId: string) => Promise<boolean>>(),
    mockStoreFromExternalUrl:
      vi.fn<(userId: string, sourceUrl: string) => Promise<string | null>>(),
    mockPrisma: mockDeep<PrismaClient>(),
    mockCaptureException: vi.fn(),
    mockHasUnexpiredPendingForEmail: vi.fn<(email: string) => Promise<boolean>>(),
    mockCapturePosthogEvent: vi.fn<CapturePosthogEvent>(),
    configState: { config: undefined as AuthConfig | undefined },
  };
});

vi.mock("@automark/auth", () => ({
  createAuth: (config: AuthConfig) => {
    configState.config = config;
    return mockCreateAuth(config);
  },
}));

vi.mock("@automark/db", () => ({
  prisma: mockPrisma,
  repositories: { teamInvite: { hasUnexpiredPendingForEmail: mockHasUnexpiredPendingForEmail } },
}));

vi.mock("../../../src/lib/posthog.js", () => ({ capturePosthogEvent: mockCapturePosthogEvent }));

vi.mock("../../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/lib/error-reporting.js")>()),
  reportError: mockCaptureException,
}));

const { mockEnv } = vi.hoisted(() => ({
  mockEnv: {
    APP_URL: "https://automark.example",
    BASE_URL: "https://api.automark.example",
    BETTER_AUTH_SECRET: "secret",
    CORS_ORIGIN: ["https://automark.example", "*"],
    COOKIE_DOMAIN: ".automark.example",
    TURNSTILE_SECRET_KEY: "turnstile-secret",
    GOOGLE_OAUTH_CLIENT_ID: "google-login-client-id" as string | undefined,
    GOOGLE_OAUTH_CLIENT_SECRET: "google-login-client-secret",
    CDN_URL: "https://cdn.test",
    E2E: false,
  },
}));

vi.mock("../../../src/env.js", () => ({ env: mockEnv }));

vi.mock("../../../src/services/email.service.js", () => ({
  emailService: {
    sendEmailVerification: mockSendEmailVerification,
    sendChangeEmailConfirmation: mockSendChangeEmailConfirmation,
    sendChangeEmailVerification: mockSendChangeEmailVerification,
    sendEmailChanged: mockSendEmailChanged,
    sendPasswordReset: mockSendPasswordReset,
    sendPasswordChanged: mockSendPasswordChanged,
    sendMagicLink: mockSendMagicLink,
  },
}));

vi.mock("../../../src/services/avatar.service.js", () => ({
  avatarService: { storeFromExternalUrl: mockStoreFromExternalUrl },
}));

vi.mock("../../../src/lib/magic-link-throttle.js", () => ({
  magicLinkSendThrottle: { tryAcquire: mockTryAcquire },
}));

vi.mock("../../../src/lib/change-email-throttle.js", () => ({
  changeEmailConfirmationThrottle: { tryAcquire: mockChangeEmailConfirmationTryAcquire },
  changeEmailVerificationThrottle: { tryAcquire: mockChangeEmailVerificationTryAcquire },
}));

const mockSetUser = vi.spyOn(ErrorScope.prototype, "setUser");
await import("../../../src/lib/auth.js");

function getConfig(): AuthConfig {
  if (!configState.config) {
    throw new Error("createAuth was not called");
  }
  return configState.config;
}

function getRehostAvatar(): AuthConfig["rehostExternalAvatar"] {
  return getConfig().rehostExternalAvatar;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("lib/auth", () => {
  it("threads the Turnstile secret and the E2E flag from env into the auth config", () => {
    const config = getConfig();

    expect(config.turnstileSecretKey).toBe("turnstile-secret");
    expect(config.e2e).toBe(false);
  });

  it("threads the Google login OAuth client id and secret from env into the auth config", () => {
    const config = getConfig();

    expect(config.google).toEqual({
      clientId: "google-login-client-id",
      clientSecret: "google-login-client-secret",
    });
  });

  it("delegates sendEmailVerification to the email service with the email and url", async () => {
    await getConfig().sendEmailVerification({
      email: "alice@automark.com",
      url: "https://api.automark.example/api/auth/verify-email?token=v",
    });

    expect(mockSendEmailVerification).toHaveBeenCalledWith(
      "alice@automark.com",
      "https://api.automark.example/api/auth/verify-email?token=v",
    );
  });

  it("keeps verification resend successful when the email provider rejects the background send", async () => {
    const error = new Error("provider rejected verification email");
    mockSendEmailVerification.mockRejectedValueOnce(error);

    await expect(
      getConfig().sendEmailVerification({
        email: "alice@automark.com",
        url: "https://api.automark.example/api/auth/verify-email?token=v",
      }),
    ).resolves.toBeUndefined();

    await vi.waitFor(() => {
      expect(mockCaptureException).toHaveBeenCalledWith(error, {
        extra: { phase: "email_verification_send" },
      });
    });
  });

  it("delegates sendPasswordReset to the email service with the email and url", async () => {
    await getConfig().sendPasswordReset({
      email: "alice@automark.com",
      url: "https://automark.example/reset-password?token=r",
    });

    expect(mockSendPasswordReset).toHaveBeenCalledWith(
      "alice@automark.com",
      "https://automark.example/reset-password?token=r",
    );
  });

  it("answers the change-email approval request while its email is still sending, and reports a failed send", async () => {
    const error = new Error("provider rejected change-email approval");
    const send = Promise.withResolvers<void>();
    mockChangeEmailConfirmationTryAcquire.mockResolvedValueOnce(true);
    mockSendChangeEmailConfirmation.mockReturnValueOnce(send.promise);

    await expect(
      getConfig().sendChangeEmailConfirmation({
        userId: "u_1",
        email: "alice@automark.com",
        newEmail: "new@automark.com",
        url: "https://api.automark.example/api/auth/verify-email?token=c",
      }),
    ).resolves.toBeUndefined();
    send.reject(error);
    await settleBackgroundWork();

    expect(mockCaptureException).toHaveBeenCalledWith(error, {
      extra: { stage: "change-email-confirmation-send" },
    });
  });

  it("emails the change-email approval once the account's send throttle allows it", async () => {
    mockChangeEmailConfirmationTryAcquire.mockResolvedValueOnce(true);
    mockSendChangeEmailConfirmation.mockResolvedValueOnce(undefined);

    await getConfig().sendChangeEmailConfirmation({
      userId: "u_1",
      email: "alice@automark.com",
      newEmail: "new@automark.com",
      url: "https://automark.example/account/approve-email-change?token=c",
    });
    await settleBackgroundWork();

    expect(mockChangeEmailConfirmationTryAcquire).toHaveBeenCalledWith("u_1");
    expect(mockSendChangeEmailConfirmation).toHaveBeenCalledWith(
      "alice@automark.com",
      "new@automark.com",
      "https://automark.example/account/approve-email-change?token=c",
    );
  });

  it("sends no change-email approval while the account's send throttle refuses, still answering the request", async () => {
    mockChangeEmailConfirmationTryAcquire.mockResolvedValueOnce(false);

    await expect(
      getConfig().sendChangeEmailConfirmation({
        userId: "u_1",
        email: "alice@automark.com",
        newEmail: "new@automark.com",
        url: "https://automark.example/account/approve-email-change?token=c",
      }),
    ).resolves.toBeUndefined();
    await settleBackgroundWork();

    expect(mockSendChangeEmailConfirmation).not.toHaveBeenCalled();
  });

  it("answers the email-changed notice at once and reports a failed background send", async () => {
    const error = new Error("provider rejected email-changed notice");
    mockSendEmailChanged.mockRejectedValueOnce(error);

    await expect(
      getConfig().sendEmailChanged({ email: "alice@automark.com", newEmail: "new@automark.com" }),
    ).resolves.toBeUndefined();
    await settleBackgroundWork();

    expect(mockCaptureException).toHaveBeenCalledWith(error, {
      extra: { stage: "email-changed-send" },
    });
  });

  it("answers the approval click while the new address's link is still sending, and reports a failed send", async () => {
    const error = new Error("provider rejected change-email verification");
    const send = Promise.withResolvers<void>();
    mockChangeEmailVerificationTryAcquire.mockResolvedValueOnce(true);
    mockSendChangeEmailVerification.mockReturnValueOnce(send.promise);

    await expect(
      getConfig().sendChangeEmailVerification({
        userId: "u_1",
        newEmail: "new@automark.com",
        url: "https://api.automark.example/api/auth/verify-email?token=t",
      }),
    ).resolves.toBeUndefined();
    send.reject(error);
    await settleBackgroundWork();

    expect(mockCaptureException).toHaveBeenCalledWith(error, {
      extra: { stage: "change-email-verification-send" },
    });
  });

  it("delegates sendPasswordChanged to the email service with the current email", async () => {
    await getConfig().sendPasswordChanged({ email: "alice@automark.com" });

    expect(mockSendPasswordChanged).toHaveBeenCalledWith("alice@automark.com");
  });

  it("sends the magic link to the email service in the background once the send throttle allows it", async () => {
    mockTryAcquire.mockResolvedValueOnce(true);
    mockSendMagicLink.mockResolvedValueOnce(undefined);

    await getConfig().sendMagicLink({
      email: "alice@automark.com",
      url: "https://api.automark.example/api/auth/magic-link/verify?token=m",
    });
    await settleBackgroundWork();

    expect(mockTryAcquire).toHaveBeenCalledWith("alice@automark.com");
    expect(mockSendMagicLink).toHaveBeenCalledWith(
      "alice@automark.com",
      "https://api.automark.example/api/auth/magic-link/verify?token=m",
    );
  });

  it("sends nothing while the email's send throttle refuses", async () => {
    mockTryAcquire.mockResolvedValueOnce(false);

    await getConfig().sendMagicLink({
      email: "alice@automark.com",
      url: "https://api.automark.example/api/auth/magic-link/verify?token=m",
    });
    await settleBackgroundWork();

    expect(mockSendMagicLink).not.toHaveBeenCalled();
  });

  it("answers the magic-link send at once and reports a failed background send", async () => {
    const error = new Error("provider rejected magic link");
    mockTryAcquire.mockResolvedValueOnce(true);
    mockSendMagicLink.mockRejectedValueOnce(error);

    await expect(
      getConfig().sendMagicLink({
        email: "alice@automark.com",
        url: "https://api.automark.example/api/auth/magic-link/verify?token=m",
      }),
    ).resolves.toBeUndefined();
    await settleBackgroundWork();

    expect(mockCaptureException).toHaveBeenCalledWith(error, {
      extra: { stage: "magic-link-send" },
    });
  });
});

describe("lib/auth rehostExternalAvatar", () => {
  it("delegates the image url to the avatar service and returns its result", async () => {
    mockStoreFromExternalUrl.mockResolvedValueOnce("https://cdn.test/avatars/u_1/uuid.png");

    const result = await getRehostAvatar()("u_1", "https://lh3.googleusercontent.com/a/abc");

    expect(result).toBe("https://cdn.test/avatars/u_1/uuid.png");
    expect(mockStoreFromExternalUrl).toHaveBeenCalledWith(
      "u_1",
      "https://lh3.googleusercontent.com/a/abc",
    );
  });

  it("returns null when the avatar service declines to re-host (e.g. a CDN-origin url)", async () => {
    mockStoreFromExternalUrl.mockResolvedValueOnce(null);

    const result = await getRehostAvatar()("u_1", "https://cdn.test/avatars/u_1/existing.png");

    expect(result).toBeNull();
    expect(mockStoreFromExternalUrl).toHaveBeenCalledWith(
      "u_1",
      "https://cdn.test/avatars/u_1/existing.png",
    );
  });

  it("attributes the re-host to the new user on its own isolation scope, since no session middleware runs for auth routes", async () => {
    mockStoreFromExternalUrl.mockResolvedValueOnce(null);

    await getRehostAvatar()("u_1", "https://lh3.googleusercontent.com/a/abc");

    expect(mockSetUser).toHaveBeenCalledWith("u_1");
  });
});

describe("lib/auth onUserCreated", () => {
  const SIGNUP: UserCreatedParams = {
    userId: "u_new",
    email: "new@automark.com",
    name: "New User",
    createdAt: TIMESTAMP,
    method: "email",
  };

  function capturedResolver(): ResolvePosthogCapture<ServerAnalyticsEventName> {
    const resolve = mockCapturePosthogEvent.mock.calls[0]?.[1];

    if (resolve === undefined) {
      throw new Error("capturePosthogEvent was not called");
    }

    return resolve;
  }

  async function resolveSignup(
    params: UserCreatedParams = SIGNUP,
  ): Promise<PosthogCapture<ServerAnalyticsEventName> | null> {
    getConfig().onUserCreated(params);
    return capturedResolver()();
  }

  beforeEach(() => {
    mockHasUnexpiredPendingForEmail.mockResolvedValue(false);
  });

  it("reports the new account to PostHog as user_signed_up", () => {
    getConfig().onUserCreated(SIGNUP);

    expect(mockCapturePosthogEvent).toHaveBeenCalledExactlyOnceWith(
      "user_signed_up",
      expect.any(Function),
    );
  });

  it("returns at once, leaving the invite lookup to the background resolver", () => {
    getConfig().onUserCreated(SIGNUP);

    expect(mockHasUnexpiredPendingForEmail).not.toHaveBeenCalled();
  });

  it("names the new user's id as the distinct id, the one the browser identifies with", async () => {
    const capture = await resolveSignup();

    expect(capture?.distinctId).toBe("u_new");
  });

  it("stamps the event with the account's creation time", async () => {
    const capture = await resolveSignup();

    expect(capture?.timestamp).toBe(TIMESTAMP);
  });

  it("derives the event uuid from the user id, so a repeated hook names the same event", async () => {
    const capture = await resolveSignup();

    expect(capture?.uuid).toBe(derivedUuid("user_signed_up", "u_new"));
  });

  it("carries the sign-up method", async () => {
    const capture = await resolveSignup({ ...SIGNUP, method: "google" });

    expect(capture?.properties).toMatchObject({ method: "google" });
  });

  it("sets the person's email and name", async () => {
    const capture = await resolveSignup();

    expect(capture?.properties).toMatchObject({
      $set: { email: "new@automark.com", name: "New User" },
    });
  });

  it("flags a signup whose email has a pending team invite as invited", async () => {
    mockHasUnexpiredPendingForEmail.mockResolvedValueOnce(true);

    const capture = await resolveSignup();

    expect(mockHasUnexpiredPendingForEmail).toHaveBeenCalledWith("new@automark.com");
    expect(capture?.properties).toMatchObject({ invited: true });
  });

  it("flags a signup with no pending team invite as not invited", async () => {
    const capture = await resolveSignup();

    expect(capture?.properties).toMatchObject({ invited: false });
  });
});

describe("lib/auth without a Google OAuth client", () => {
  it("turns Google sign-in off", async () => {
    mockEnv.GOOGLE_OAUTH_CLIENT_ID = undefined;
    vi.resetModules();

    await import("../../../src/lib/auth.js");

    expect(getConfig().google).toBeNull();
  });
});
