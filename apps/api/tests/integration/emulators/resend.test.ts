import {
  changeEmailConfirmationSubject,
  changeEmailVerificationSubject,
  emailChangedSubject,
  emailVerificationSubject,
  magicLinkSubject,
  passwordChangedSubject,
  passwordResetSubject,
} from "@huglead/emails";
import { emails, routes } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import * as errorReporting from "../../../src/lib/error-reporting.js";
import { readJson } from "../../helpers/emulators/common.js";
import { emulators } from "../../helpers/emulators/context.js";

vi.mock("../../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/lib/error-reporting.js")>()),
  reportError: vi.fn(),
}));

const { env } = await import("../../../src/env.js");
const { EmailService } = await import("../../../src/services/email.service.js");

const { resend } = emulators();

const SENDER = `Huglead <${emails.helloSender}>`;
const OUTSIDER = "outsider@huglead-emulated.test";

const EmailListSchema = z.object({ data: z.array(z.object({ id: z.string() })) });
const DeliveredEmailSchema = z.object({
  from: z.string(),
  to: z.array(z.string()),
  reply_to: z.array(z.string()),
  subject: z.string(),
  html: z.string(),
  text: z.string(),
});

type DeliveredEmail = z.infer<typeof DeliveredEmailSchema>;

const emailService = new EmailService();

function uniqueLink(path: string): string {
  return `${env.APP_URL}/${path}/${randomUUID()}`;
}

async function heldEmailIds(): Promise<string[]> {
  const list = await readJson(
    await fetch(`${resend.url}/emails`),
    EmailListSchema,
    "Listing the resend emulator's emails",
  );

  return list.data.map((email) => email.id);
}

async function deliveredBy(send: () => Promise<void>): Promise<DeliveredEmail> {
  const before = new Set(await heldEmailIds());

  await send();

  const added = (await heldEmailIds()).filter((id) => !before.has(id));
  expect(added).toHaveLength(1);

  return readJson(
    await fetch(`${resend.url}/emails/${added[0] ?? ""}`),
    DeliveredEmailSchema,
    "Reading the delivered email",
  );
}

function expectBodiesToCarry(email: DeliveredEmail, details: readonly string[]): void {
  for (const detail of details) {
    expect(email.html).toContain(detail);
    expect(email.text).toContain(detail);
  }
}

beforeEach(() => {
  vi.mocked(errorReporting.reportError).mockClear();
});

describe("EmailService against the resend emulator (integration, emulators)", () => {
  it.each([
    {
      method: "sendChangeEmailVerification",
      subject: changeEmailVerificationSubject,
      send: (to: string, link: string) => emailService.sendChangeEmailVerification(to, link),
    },
    {
      method: "sendEmailVerification",
      subject: emailVerificationSubject,
      send: (to: string, link: string) => emailService.sendEmailVerification(to, link),
    },
    {
      method: "sendMagicLink",
      subject: magicLinkSubject,
      send: (to: string, link: string) => emailService.sendMagicLink(to, link),
    },
    {
      method: "sendPasswordReset",
      subject: passwordResetSubject,
      send: (to: string, link: string) => emailService.sendPasswordReset(to, link),
    },
  ])("$method delivers its link to the recipient", async ({ subject, send }) => {
    const link = uniqueLink("auth");

    const email = await deliveredBy(() => send(resend.recipient, link));

    expect(email).toMatchObject({
      from: SENDER,
      to: [resend.recipient],
      reply_to: [emails.support],
      subject,
    });
    expectBodiesToCarry(email, [link]);
  });

  it("sendChangeEmailConfirmation delivers the approval link and names the new address", async () => {
    const link = uniqueLink("auth");
    const newEmail = `new-${randomUUID().slice(0, 8)}@huglead-emulated.test`;

    const email = await deliveredBy(() =>
      emailService.sendChangeEmailConfirmation(resend.recipient, newEmail, link),
    );

    expect(email).toMatchObject({
      from: SENDER,
      to: [resend.recipient],
      reply_to: [emails.support],
      subject: changeEmailConfirmationSubject,
    });
    expectBodiesToCarry(email, [link, newEmail]);
  });

  it("sendEmailChanged delivers the notice naming the new address and the support address", async () => {
    const newEmail = `new-${randomUUID().slice(0, 8)}@huglead-emulated.test`;

    const email = await deliveredBy(() =>
      emailService.sendEmailChanged(resend.recipient, newEmail),
    );

    expect(email).toMatchObject({
      from: SENDER,
      to: [resend.recipient],
      reply_to: [emails.support],
      subject: emailChangedSubject,
    });
    expectBodiesToCarry(email, [newEmail, emails.support]);
  });

  it("sendTeamInvite delivers the invite's accept link, team, inviter and role", async () => {
    const token = randomUUID();

    const email = await deliveredBy(() =>
      emailService.sendTeamInvite({
        toEmail: resend.recipient,
        token,
        teamName: "Emulated Builders",
        inviterName: "Ada Emulated",
        role: "member",
      }),
    );

    expect(email).toMatchObject({
      from: SENDER,
      to: [resend.recipient],
      reply_to: [emails.support],
      subject: "You've been invited to Emulated Builders on Huglead",
    });
    expectBodiesToCarry(email, [`${env.APP_URL}/invite/${token}`, "Ada Emulated", "a Member"]);
  });

  it("sendPlanDowngradeDropped delivers the team's billing link, name and date", async () => {
    const teamSlug = `emulated-${randomUUID().slice(0, 8)}`;

    const email = await deliveredBy(() =>
      emailService.sendPlanDowngradeDropped({
        toEmail: resend.recipient,
        teamName: "Emulated Builders",
        teamSlug,
        plan: "solo",
        currentPlan: "team",
        effectiveAt: new Date("2026-12-01T00:00:00.000Z"),
      }),
    );

    expect(email).toMatchObject({
      from: SENDER,
      to: [resend.recipient],
      reply_to: [emails.support],
      subject: "Your downgrade to Solo didn't apply",
    });
    expectBodiesToCarry(email, [
      `${env.APP_URL}${routes.teamBilling(teamSlug)}`,
      "Emulated Builders",
      "December 1, 2026",
    ]);
  });

  it("sendPasswordChanged delivers the notice with the support address and reports nothing", async () => {
    const email = await deliveredBy(() => emailService.sendPasswordChanged(resend.recipient));

    expect(email).toMatchObject({
      from: SENDER,
      to: [resend.recipient],
      reply_to: [emails.support],
      subject: passwordChangedSubject,
    });
    expectBodiesToCarry(email, [emails.support]);
    expect(errorReporting.reportError).not.toHaveBeenCalled();
  });

  it("throws the emulator's validation_error for a recipient outside the allowlist", async () => {
    const before = await heldEmailIds();

    await expect(emailService.sendMagicLink(OUTSIDER, uniqueLink("auth"))).rejects.toThrow(
      `Resend send failed (validation_error): ${OUTSIDER} is not in the allowlist: ` +
        `${resend.allowlist.join(", ")}.`,
    );

    await expect(heldEmailIds()).resolves.toEqual(before);
  });
});
