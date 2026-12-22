import type { RenderedEmail } from "@automark/emails";
import { httpStatus } from "@automark/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  mockEnv: {
    E2E: true,
    RESEND_API_KEY: "re_test_key",
    APP_URL: "https://app.test",
    CDN_URL: "https://cdn.test",
  },
  render: vi.fn<() => RenderedEmail>(),
}));

const fetchMock = vi.fn<typeof fetch>();

vi.mock("../../../src/env.js", () => ({ env: h.mockEnv }));
vi.mock("@automark/emails", () => ({
  renderChangeEmailConfirmationEmail: h.render,
  renderChangeEmailVerificationEmail: h.render,
  renderEmailChangedEmail: h.render,
  renderEmailVerificationEmail: h.render,
  renderMagicLinkEmail: h.render,
  renderPasswordChangedEmail: h.render,
  renderPasswordResetEmail: h.render,
  renderPlanDowngradeDroppedEmail: h.render,
  renderTeamInviteEmail: h.render,
}));

const { EmailService } = await import("../../../src/services/email.service.js");
const { listE2eEmails } = await import("../../../src/lib/e2e-outbox.js");

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(new Response(null, { status: httpStatus.OK }));
  h.render.mockReturnValue({ subject: "Subject", html: "<p>Body</p>", text: "Body" });
  h.mockEnv.E2E = true;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("EmailService E2E outbox", () => {
  it("records each auth email with its link instead of sending it", async () => {
    const service = new EmailService();

    await service.sendEmailVerification("auth@example.com", "https://app.test/verify");
    await service.sendChangeEmailConfirmation(
      "auth@example.com",
      "new@example.com",
      "https://app.test/approve",
    );
    await service.sendChangeEmailVerification("auth@example.com", "https://app.test/change");
    await service.sendEmailChanged("auth@example.com", "new@example.com");
    await service.sendPasswordReset("auth@example.com", "https://app.test/reset");
    await service.sendMagicLink("auth@example.com", "https://app.test/magic");
    await service.sendPasswordChanged("auth@example.com");

    expect(
      listE2eEmails("auth@example.com").map(({ kind, to, url }) => ({ kind, to, url })),
    ).toEqual([
      { kind: "password-changed", to: "auth@example.com", url: null },
      { kind: "magic-link", to: "auth@example.com", url: "https://app.test/magic" },
      { kind: "password-reset", to: "auth@example.com", url: "https://app.test/reset" },
      { kind: "email-changed", to: "auth@example.com", url: null },
      { kind: "change-email-verification", to: "auth@example.com", url: "https://app.test/change" },
      {
        kind: "change-email-confirmation",
        to: "auth@example.com",
        url: "https://app.test/approve",
      },
      { kind: "email-verification", to: "auth@example.com", url: "https://app.test/verify" },
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(h.render).not.toHaveBeenCalled();
  });

  it("leaves emails outside the auth kinds out of the outbox", async () => {
    await new EmailService().sendTeamInvite({
      toEmail: "invitee@example.com",
      token: "tok_invite",
      teamName: "Team",
      inviterName: "Owner",
      role: "member",
    });

    expect(listE2eEmails("invitee@example.com")).toEqual([]);
  });

  it("records nothing outside E2E", async () => {
    h.mockEnv.E2E = false;

    await new EmailService().sendPasswordReset("prod@example.com", "https://app.test/reset");

    expect(listE2eEmails("prod@example.com")).toEqual([]);
  });
});
