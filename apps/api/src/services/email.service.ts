import {
  renderChangeEmailConfirmationEmail,
  renderChangeEmailVerificationEmail,
  renderEmailChangedEmail,
  renderEmailVerificationEmail,
  renderMagicLinkEmail,
  renderNewLeadsEmail,
  renderPasswordChangedEmail,
  renderPasswordResetEmail,
  renderPlanDowngradeDroppedEmail,
  renderTeamInviteEmail,
  type RenderedEmail,
  type RenderNewLeadsParams,
} from "@huglead/emails";
import type { TeamPlanKey } from "@huglead/shared/constants";
import { emails, planLabels, routes } from "@huglead/shared/constants";
import type { AssignableTeamRole } from "@huglead/shared/dtos";
import { readJsonBodyOrNull } from "@huglead/shared/utils";
import { createHash } from "node:crypto";
import * as z from "zod";
import { env } from "../env.js";
import { recordE2eEmail, type E2eEmailRecord } from "../lib/e2e-outbox.js";
import { reportError } from "../lib/error-reporting.js";

const RESEND_SEND_URL = "https://api.resend.com/emails";
const RESEND_FALLBACK_ERROR_NAME = "application_error";
const RESEND_UNREACHABLE_MESSAGE = "Unable to fetch data. The request could not be resolved.";

const ResendErrorBodySchema = z.object({
  name: z.string().optional(),
  message: z.string().optional(),
});

type ResendErrorBody = z.infer<typeof ResendErrorBodySchema>;

const invitedRoleText: Readonly<Record<AssignableTeamRole, string>> = {
  admin: "an Admin",
  member: "a Member",
};

const emailDateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });

function hashRecipient(toEmail: string): string {
  return createHash("sha256").update(toEmail).digest("hex");
}

export interface SendPlanDowngradeDroppedParams {
  toEmail: string;
  teamName: string;
  teamSlug: string;
  plan: TeamPlanKey;
  currentPlan: TeamPlanKey;
  effectiveAt: Date;
}

export type SendNewLeadsParams = Omit<RenderNewLeadsParams, "appUrl" | "cdnUrl"> & {
  toEmail: string;
};

interface SendRenderedOptions {
  headers?: Record<string, string>;
  hideErrorDetail?: boolean;
  outbox?: Omit<E2eEmailRecord, "to">;
}

interface ResendSendPayload {
  from: string;
  to: string;
  reply_to: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
}

async function toResendSendError(response: Response, hideDetail: boolean): Promise<Error> {
  const body = await readJsonBodyOrNull(response);
  const parsed = ResendErrorBodySchema.safeParse(body);
  const error: ResendErrorBody = parsed.success ? parsed.data : {};
  const name = error.name ?? RESEND_FALLBACK_ERROR_NAME;
  const detail = hideDetail ? undefined : error.message;
  const message = detail ?? `HTTP ${String(response.status)}`;

  return new Error(`Resend send failed (${name}): ${message}`);
}

async function postResendEmail(
  apiKey: string,
  payload: ResendSendPayload,
  hideErrorDetail: boolean,
): Promise<void> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };

  let response: Response;

  try {
    response = await fetch(RESEND_SEND_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
  } catch (err) {
    throw new Error(
      `Resend send failed (${RESEND_FALLBACK_ERROR_NAME}): ${RESEND_UNREACHABLE_MESSAGE}`,
      { cause: err },
    );
  }

  if (!response.ok) {
    throw await toResendSendError(response, hideErrorDetail);
  }

  await response.body?.cancel();
}

export class EmailService {
  private readonly apiKey: string | null;

  public constructor() {
    this.apiKey = env.E2E || !env.RESEND_API_KEY ? null : env.RESEND_API_KEY;
  }

  private resolveApiKey(purpose: string, recipientEmail: string): string | null {
    if (this.apiKey === null) {
      console.log(
        `[email] Resend inert; skipping ${purpose} to sha256:${hashRecipient(recipientEmail)}`,
      );

      return null;
    }

    return this.apiKey;
  }

  private async sendRendered(
    label: string,
    toEmail: string,
    render: () => RenderedEmail,
    options: SendRenderedOptions = {},
  ): Promise<void> {
    if (env.E2E && options.outbox !== undefined) {
      recordE2eEmail({ ...options.outbox, to: toEmail });
    }

    const apiKey = this.resolveApiKey(label, toEmail);

    if (apiKey === null) {
      return;
    }

    const { subject, html, text } = render();

    const payload: ResendSendPayload = {
      from: `Huglead <${emails.helloSender}>`,
      to: toEmail,
      reply_to: emails.support,
      subject,
      html,
      text,
      headers: options.headers,
    };

    await postResendEmail(apiKey, payload, options.hideErrorDetail === true);
  }

  public async sendChangeEmailConfirmation(
    toEmail: string,
    newEmail: string,
    approveUrl: string,
  ): Promise<void> {
    await this.sendRendered(
      "change-email confirmation",
      toEmail,
      () =>
        renderChangeEmailConfirmationEmail({
          appUrl: env.APP_URL,
          approveUrl,
          cdnUrl: env.CDN_URL,
          newEmail,
        }),
      { outbox: { kind: "change-email-confirmation", url: approveUrl } },
    );
  }

  public async sendChangeEmailVerification(newEmail: string, verifyUrl: string): Promise<void> {
    await this.sendRendered(
      "change-email verification",
      newEmail,
      () =>
        renderChangeEmailVerificationEmail({
          appUrl: env.APP_URL,
          cdnUrl: env.CDN_URL,
          verifyUrl,
        }),
      { outbox: { kind: "change-email-verification", url: verifyUrl } },
    );
  }

  public async sendEmailChanged(toEmail: string, newEmail: string): Promise<void> {
    await this.sendRendered(
      "email-changed notice",
      toEmail,
      () =>
        renderEmailChangedEmail({
          appUrl: env.APP_URL,
          cdnUrl: env.CDN_URL,
          newEmail,
          supportEmail: emails.support,
        }),
      { outbox: { kind: "email-changed", url: null } },
    );
  }

  public async sendEmailVerification(toEmail: string, verifyUrl: string): Promise<void> {
    await this.sendRendered(
      "email verification",
      toEmail,
      () =>
        renderEmailVerificationEmail({
          appUrl: env.APP_URL,
          cdnUrl: env.CDN_URL,
          verifyUrl,
        }),
      { outbox: { kind: "email-verification", url: verifyUrl } },
    );
  }

  public async sendMagicLink(toEmail: string, loginUrl: string): Promise<void> {
    await this.sendRendered(
      "magic-link login",
      toEmail,
      () => renderMagicLinkEmail({ appUrl: env.APP_URL, cdnUrl: env.CDN_URL, loginUrl }),
      { outbox: { kind: "magic-link", url: loginUrl } },
    );
  }

  public async sendPasswordReset(toEmail: string, resetUrl: string): Promise<void> {
    await this.sendRendered(
      "password reset",
      toEmail,
      () =>
        renderPasswordResetEmail({
          appUrl: env.APP_URL,
          cdnUrl: env.CDN_URL,
          resetUrl,
        }),
      { outbox: { kind: "password-reset", url: resetUrl } },
    );
  }

  public async sendTeamInvite(params: {
    toEmail: string;
    token: string;
    teamName: string;
    inviterName: string;
    role: AssignableTeamRole;
  }): Promise<void> {
    await this.sendRendered("team invite", params.toEmail, () =>
      renderTeamInviteEmail({
        appUrl: env.APP_URL,
        cdnUrl: env.CDN_URL,
        acceptUrl: `${env.APP_URL}/invite/${params.token}`,
        teamName: params.teamName,
        inviterName: params.inviterName,
        role: invitedRoleText[params.role],
      }),
    );
  }

  public async sendPlanDowngradeDropped(params: SendPlanDowngradeDroppedParams): Promise<void> {
    await this.sendRendered("plan downgrade dropped", params.toEmail, () =>
      renderPlanDowngradeDroppedEmail({
        appUrl: env.APP_URL,
        cdnUrl: env.CDN_URL,
        billingUrl: `${env.APP_URL}${routes.teamBilling(params.teamSlug)}`,
        teamName: params.teamName,
        plan: planLabels[params.plan],
        currentPlan: planLabels[params.currentPlan],
        date: emailDateFormat.format(params.effectiveAt),
      }),
    );
  }

  public async sendNewLeads({ toEmail, ...params }: SendNewLeadsParams): Promise<void> {
    await this.sendRendered(
      "new leads",
      toEmail,
      () => renderNewLeadsEmail({ appUrl: env.APP_URL, cdnUrl: env.CDN_URL, ...params }),
      {
        headers: {
          "List-Unsubscribe": `<${params.unsubscribeUrl}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
        hideErrorDetail: true,
      },
    );
  }

  public async sendPasswordChanged(toEmail: string): Promise<void> {
    try {
      await this.sendRendered(
        "password-changed notice",
        toEmail,
        () =>
          renderPasswordChangedEmail({
            appUrl: env.APP_URL,
            cdnUrl: env.CDN_URL,
            supportEmail: emails.support,
          }),
        { outbox: { kind: "password-changed", url: null } },
      );
    } catch (err) {
      reportError(err, {
        extra: {
          stage: "password-changed-email",
          recipient: `sha256:${hashRecipient(toEmail)}`,
        },
      });
    }
  }
}

export const emailService = new EmailService();
