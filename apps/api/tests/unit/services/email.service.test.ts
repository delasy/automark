import type {
  RenderChangeEmailConfirmationParams,
  RenderedEmail,
  RenderEmailChangedParams,
  RenderPlanDowngradeDroppedParams,
} from "@automark/emails";
import { httpStatus } from "@automark/shared/constants";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface ResendErrorBody {
  statusCode: number;
  name: string;
  message: string;
}

interface SentRequest {
  url: string;
  method: string | undefined;
  headers: Headers;
  payload: unknown;
}

const {
  mockRenderChangeEmailConfirmationEmail,
  mockRenderChangeEmailVerificationEmail,
  mockRenderEmailChangedEmail,
  mockRenderEmailVerificationEmail,
  mockRenderMagicLinkEmail,
  mockRenderPasswordResetEmail,
  mockRenderPasswordChangedEmail,
  mockRenderTeamInviteEmail,
  mockRenderPlanDowngradeDroppedEmail,
  mockReportError,
  mockEnv,
} = vi.hoisted(() => ({
  mockRenderChangeEmailConfirmationEmail:
    vi.fn<(params: RenderChangeEmailConfirmationParams) => RenderedEmail>(),
  mockRenderEmailChangedEmail: vi.fn<(params: RenderEmailChangedParams) => RenderedEmail>(),
  mockRenderChangeEmailVerificationEmail: vi.fn<
    (params: { appUrl: string; cdnUrl: string; verifyUrl: string }) => {
      subject: string;
      html: string;
      text: string;
    }
  >(),
  mockRenderEmailVerificationEmail: vi.fn<
    (params: { appUrl: string; cdnUrl: string; verifyUrl: string }) => {
      subject: string;
      html: string;
      text: string;
    }
  >(),
  mockRenderMagicLinkEmail: vi.fn<
    (params: { appUrl: string; cdnUrl: string; loginUrl: string }) => {
      subject: string;
      html: string;
      text: string;
    }
  >(),
  mockRenderPasswordResetEmail: vi.fn<
    (params: { appUrl: string; cdnUrl: string; resetUrl: string }) => {
      subject: string;
      html: string;
      text: string;
    }
  >(),
  mockRenderPasswordChangedEmail: vi.fn<
    (params: { appUrl: string; cdnUrl: string; supportEmail: string }) => {
      subject: string;
      html: string;
      text: string;
    }
  >(),
  mockRenderTeamInviteEmail: vi.fn<
    (params: {
      appUrl: string;
      cdnUrl: string;
      acceptUrl: string;
      teamName: string;
      inviterName: string;
      role: string;
    }) => {
      subject: string;
      html: string;
      text: string;
    }
  >(),
  mockRenderPlanDowngradeDroppedEmail:
    vi.fn<(params: RenderPlanDowngradeDroppedParams) => RenderedEmail>(),
  mockReportError: vi.fn(),
  mockEnv: {
    E2E: false,
    RESEND_API_KEY: "re_test_key" as string | undefined,
    APP_URL: "https://automark.example",
    CDN_URL: "https://dev.cdn.automark.example",
  },
}));

vi.mock("@automark/emails", () => ({
  renderChangeEmailConfirmationEmail: mockRenderChangeEmailConfirmationEmail,
  renderChangeEmailVerificationEmail: mockRenderChangeEmailVerificationEmail,
  renderEmailChangedEmail: mockRenderEmailChangedEmail,
  renderEmailVerificationEmail: mockRenderEmailVerificationEmail,
  renderMagicLinkEmail: mockRenderMagicLinkEmail,
  renderPasswordResetEmail: mockRenderPasswordResetEmail,
  renderPasswordChangedEmail: mockRenderPasswordChangedEmail,
  renderTeamInviteEmail: mockRenderTeamInviteEmail,
  renderPlanDowngradeDroppedEmail: mockRenderPlanDowngradeDroppedEmail,
}));

vi.mock("@automark/shared/constants", async (importOriginal) => ({
  httpStatus: (await importOriginal<typeof import("@automark/shared/constants")>()).httpStatus,
  emails: {
    hello: "hello@automark.example",
    helloSender: "hello@mail.automark.example",
    support: "support@automark.example",
  },
  planLabels: { solo: "Solo", team: "Team", business: "Business", enterprise: "Enterprise" },
  routes: {
    teamBilling: (teamSlug: string) => `/${teamSlug}/settings/billing`,
  },
}));

vi.mock("../../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
}));

vi.mock("../../../src/env.js", () => ({ env: mockEnv }));

const { EmailService } = await import("../../../src/services/email.service.js");

const fetchMock = vi.fn<typeof fetch>();

function resendAccepted(): Response {
  return new Response(JSON.stringify({ id: "email-id" }), {
    status: httpStatus.OK,
    headers: { "Content-Type": "application/json" },
  });
}

function resendRejected(body: ResendErrorBody): Response {
  return new Response(JSON.stringify(body), {
    status: body.statusCode,
    headers: { "Content-Type": "application/json" },
  });
}

function lastSend(): SentRequest {
  const call = fetchMock.mock.calls.at(-1);

  if (!call) {
    throw new Error("fetch was not called");
  }

  const [input, init = {}] = call;
  const payload: unknown = JSON.parse(String(init.body));

  return { url: String(input), method: init.method, headers: new Headers(init.headers), payload };
}

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  mockEnv.E2E = false;
  mockEnv.RESEND_API_KEY = "re_test_key";
  mockEnv.APP_URL = "https://automark.example";
  mockEnv.CDN_URL = "https://dev.cdn.automark.example";
  mockRenderMagicLinkEmail.mockReturnValue({
    subject: "Your Automark login link",
    html: "<p>log in at https://automark.example/api/auth/magic-link/verify?token=m</p>",
    text: "log in at https://automark.example/api/auth/magic-link/verify?token=m",
  });
  mockRenderPasswordChangedEmail.mockReturnValue({
    subject: "Your password was changed",
    html: "<p>your password was changed, contact support@automark.example</p>",
    text: "your password was changed, contact support@automark.example",
  });
  mockRenderPlanDowngradeDroppedEmail.mockReturnValue({
    subject: "Alpha stays on Business",
    html: "<p>Alpha stays on Business</p>",
    text: "Alpha stays on Business",
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const downgrade = {
  toEmail: "owner@automark.com",
  teamName: "Alpha",
  teamSlug: "alpha",
  plan: "team",
  currentPlan: "business",
  effectiveAt: new Date("2026-08-01T00:00:00.000Z"),
} as const;

type EmailServiceInstance = InstanceType<typeof EmailService>;

describe("EmailService constructor", () => {
  it("authorizes every send with the configured API key", async () => {
    fetchMock.mockResolvedValueOnce(resendAccepted());

    await new EmailService().sendMagicLink(
      "alice@automark.com",
      "https://api.automark.example/login-link",
    );

    expect(lastSend().headers.get("Authorization")).toBe("Bearer re_test_key");
  });

  it("stays inert when E2E is true even with an API key configured", async () => {
    mockEnv.E2E = true;
    vi.spyOn(console, "log").mockReturnValue(undefined);

    await new EmailService().sendMagicLink(
      "alice@automark.com",
      "https://api.automark.example/login-link",
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    {
      method: "sendChangeEmailConfirmation",
      render: mockRenderChangeEmailConfirmationEmail,
      recipient: "alice@automark.com",
      typed: ["alice@automark.com", "new@automark.com"],
      send: (service: EmailServiceInstance) =>
        service.sendChangeEmailConfirmation(
          "alice@automark.com",
          "new@automark.com",
          "https://api.automark.example/verify",
        ),
    },
    {
      method: "sendChangeEmailVerification",
      render: mockRenderChangeEmailVerificationEmail,
      recipient: "new@automark.com",
      typed: ["new@automark.com"],
      send: (service: EmailServiceInstance) =>
        service.sendChangeEmailVerification("new@automark.com", "https://automark.example/verify"),
    },
    {
      method: "sendEmailChanged",
      render: mockRenderEmailChangedEmail,
      recipient: "alice@automark.com",
      typed: ["alice@automark.com", "new@automark.com"],
      send: (service: EmailServiceInstance) =>
        service.sendEmailChanged("alice@automark.com", "new@automark.com"),
    },
    {
      method: "sendEmailVerification",
      render: mockRenderEmailVerificationEmail,
      recipient: "alice@automark.com",
      typed: ["alice@automark.com"],
      send: (service: EmailServiceInstance) =>
        service.sendEmailVerification("alice@automark.com", "https://api.automark.example/verify"),
    },
    {
      method: "sendMagicLink",
      render: mockRenderMagicLinkEmail,
      recipient: "alice@automark.com",
      typed: ["alice@automark.com"],
      send: (service: EmailServiceInstance) =>
        service.sendMagicLink("alice@automark.com", "https://api.automark.example/login-link"),
    },
    {
      method: "sendPasswordReset",
      render: mockRenderPasswordResetEmail,
      recipient: "alice@automark.com",
      typed: ["alice@automark.com"],
      send: (service: EmailServiceInstance) =>
        service.sendPasswordReset("alice@automark.com", "https://automark.example/reset-password"),
    },
    {
      method: "sendTeamInvite",
      render: mockRenderTeamInviteEmail,
      recipient: "invitee@automark.com",
      typed: ["invitee@automark.com"],
      send: (service: EmailServiceInstance) =>
        service.sendTeamInvite({
          toEmail: "invitee@automark.com",
          token: "tok_1",
          teamName: "Alpha",
          inviterName: "Olivia",
          role: "member",
        }),
    },
    {
      method: "sendPlanDowngradeDropped",
      render: mockRenderPlanDowngradeDroppedEmail,
      recipient: "owner@automark.com",
      typed: ["owner@automark.com"],
      send: (service: EmailServiceInstance) => service.sendPlanDowngradeDropped(downgrade),
    },
    {
      method: "sendPasswordChanged",
      render: mockRenderPasswordChangedEmail,
      recipient: "alice@automark.com",
      typed: ["alice@automark.com"],
      send: (service: EmailServiceInstance) => service.sendPasswordChanged("alice@automark.com"),
    },
  ])(
    "$method sends nothing and logs only a hashed recipient when no API key is configured",
    async ({ render, recipient, typed, send }) => {
      mockEnv.RESEND_API_KEY = undefined;
      const logSpy = vi.spyOn(console, "log").mockReturnValue(undefined);

      await send(new EmailService());

      expect(fetchMock).not.toHaveBeenCalled();
      expect(render).not.toHaveBeenCalled();
      const logged = logSpy.mock.calls.flat().join("\n");
      const recipientHash = createHash("sha256").update(recipient).digest("hex");
      expect(logged).toContain(`sha256:${recipientHash}`);
      for (const value of typed) {
        expect(logged).not.toContain(value);
      }
    },
  );
});

describe("EmailService Resend transport", () => {
  it("resolves when Resend accepts the email with an empty body", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: httpStatus.OK }));

    await expect(
      new EmailService().sendMagicLink(
        "alice@automark.com",
        "https://api.automark.example/login-link",
      ),
    ).resolves.toBeUndefined();
  });

  it("falls back to application_error and the HTTP status when the error body is not JSON", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("<html>Bad Gateway</html>", { status: httpStatus.BAD_GATEWAY }),
    );

    await expect(
      new EmailService().sendMagicLink(
        "alice@automark.com",
        "https://api.automark.example/login-link",
      ),
    ).rejects.toThrow("Resend send failed (application_error): HTTP 502");
  });

  it("falls back to application_error and the HTTP status when the error body has no name or message", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ statusCode: httpStatus.INTERNAL_SERVER_ERROR }), {
        status: httpStatus.INTERNAL_SERVER_ERROR,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await expect(
      new EmailService().sendMagicLink(
        "alice@automark.com",
        "https://api.automark.example/login-link",
      ),
    ).rejects.toThrow("Resend send failed (application_error): HTTP 500");
  });

  it("wraps a network failure in the Resend send error and keeps the original cause", async () => {
    const networkError = new TypeError("fetch failed");
    fetchMock.mockRejectedValueOnce(networkError);

    const sent = new EmailService().sendMagicLink(
      "alice@automark.com",
      "https://api.automark.example/login-link",
    );

    await expect(sent).rejects.toThrow(
      "Resend send failed (application_error): Unable to fetch data. The request could not be resolved.",
    );
    await expect(sent).rejects.toMatchObject({ cause: networkError });
  });
});

describe("EmailService.sendPlanDowngradeDropped", () => {
  it("dates a downgrade due just before midnight UTC on that UTC day", async () => {
    fetchMock.mockResolvedValueOnce(resendAccepted());

    await new EmailService().sendPlanDowngradeDropped({
      ...downgrade,
      effectiveAt: new Date("2026-07-31T23:30:00.000Z"),
    });

    expect(mockRenderPlanDowngradeDroppedEmail).toHaveBeenCalledWith(
      expect.objectContaining({ date: "July 31, 2026" }),
    );
  });
});

describe("EmailService.sendPasswordChanged", () => {
  it("reports a Resend error to error tracking without throwing so the password change still succeeds", async () => {
    fetchMock.mockResolvedValueOnce(
      resendRejected({
        statusCode: httpStatus.INTERNAL_SERVER_ERROR,
        name: "application_error",
        message: "boom",
      }),
    );

    await expect(
      new EmailService().sendPasswordChanged("alice@automark.com"),
    ).resolves.toBeUndefined();

    expect(mockReportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        extra: expect.objectContaining({ stage: "password-changed-email" }),
      }),
    );
  });

  it("hashes the recipient in the error-report extra, never logging the raw address", async () => {
    fetchMock.mockRejectedValueOnce(new Error("network down"));

    await new EmailService().sendPasswordChanged("alice@automark.com");

    const recipientHash = createHash("sha256").update("alice@automark.com").digest("hex");
    expect(mockReportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        extra: expect.objectContaining({ recipient: `sha256:${recipientHash}` }),
      }),
    );
  });
});
