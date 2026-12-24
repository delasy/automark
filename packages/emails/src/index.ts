import { keepBlocks } from "./blocks.js";
import {
  changeEmailConfirmationHtml,
  changeEmailConfirmationText,
} from "./generated/change-email-confirmation.js";
import {
  changeEmailVerificationHtml,
  changeEmailVerificationText,
} from "./generated/change-email-verification.js";
import { emailChangedHtml, emailChangedText } from "./generated/email-changed.js";
import { emailVerificationHtml, emailVerificationText } from "./generated/email-verification.js";
import { magicLinkHtml, magicLinkText } from "./generated/magic-link.js";
import { newLeadsHtml, newLeadsText } from "./generated/new-leads.js";
import { passwordChangedHtml, passwordChangedText } from "./generated/password-changed.js";
import { passwordResetHtml, passwordResetText } from "./generated/password-reset.js";
import {
  planDowngradeDroppedHtml,
  planDowngradeDroppedText,
} from "./generated/plan-downgrade-dropped.js";
import { teamInviteHtml, teamInviteText } from "./generated/team-invite.js";

const TOKENS = {
  acceptUrl: "{{acceptUrl}}",
  appUrl: "{{appUrl}}",
  approveUrl: "{{approveUrl}}",
  billingUrl: "{{billingUrl}}",
  cdnUrl: "{{cdnUrl}}",
  currentPlan: "{{currentPlan}}",
  date: "{{date}}",
  inviterName: "{{inviterName}}",
  loginUrl: "{{loginUrl}}",
  moreCount: "{{moreCount}}",
  newEmail: "{{newEmail}}",
  plan: "{{plan}}",
  resetUrl: "{{resetUrl}}",
  role: "{{role}}",
  supportEmail: "{{supportEmail}}",
  teamName: "{{teamName}}",
  unsubscribeUrl: "{{unsubscribeUrl}}",
  verifyUrl: "{{verifyUrl}}",
} as const;

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

type Replacement = readonly [token: string, value: string];

const TOKEN_PATTERN = /\{\{\w+\}\}/g;

function replaceTokens(input: string, replacements: readonly Replacement[]): string {
  const values = new Map<string, string>(replacements);
  return input.replace(TOKEN_PATTERN, (token) => values.get(token) ?? token);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export const changeEmailConfirmationSubject = "Approve your Huglead email change";

export interface RenderChangeEmailConfirmationParams {
  appUrl: string;
  approveUrl: string;
  cdnUrl: string;
  newEmail: string;
}

export function renderChangeEmailConfirmationEmail(
  params: RenderChangeEmailConfirmationParams,
): RenderedEmail {
  const replacements: readonly Replacement[] = [
    [TOKENS.appUrl, params.appUrl],
    [TOKENS.cdnUrl, params.cdnUrl],
    [TOKENS.approveUrl, params.approveUrl],
  ];

  return {
    subject: changeEmailConfirmationSubject,
    html: replaceTokens(changeEmailConfirmationHtml, [
      ...replacements,
      [TOKENS.newEmail, escapeHtml(params.newEmail)],
    ]),
    text: replaceTokens(changeEmailConfirmationText, [
      ...replacements,
      [TOKENS.newEmail, params.newEmail],
    ]),
  };
}

export const emailChangedSubject = "Your Huglead email was changed";

export interface RenderEmailChangedParams {
  appUrl: string;
  cdnUrl: string;
  newEmail: string;
  supportEmail: string;
}

export function renderEmailChangedEmail(params: RenderEmailChangedParams): RenderedEmail {
  const replacements: readonly Replacement[] = [
    [TOKENS.appUrl, params.appUrl],
    [TOKENS.cdnUrl, params.cdnUrl],
    [TOKENS.supportEmail, params.supportEmail],
  ];

  return {
    subject: emailChangedSubject,
    html: replaceTokens(emailChangedHtml, [
      ...replacements,
      [TOKENS.newEmail, escapeHtml(params.newEmail)],
    ]),
    text: replaceTokens(emailChangedText, [...replacements, [TOKENS.newEmail, params.newEmail]]),
  };
}

export const changeEmailVerificationSubject = "Confirm your new email for Huglead";

export interface RenderChangeEmailVerificationParams {
  appUrl: string;
  cdnUrl: string;
  verifyUrl: string;
}

export function renderChangeEmailVerificationEmail(
  params: RenderChangeEmailVerificationParams,
): RenderedEmail {
  const replacements: readonly Replacement[] = [
    [TOKENS.appUrl, params.appUrl],
    [TOKENS.cdnUrl, params.cdnUrl],
    [TOKENS.verifyUrl, params.verifyUrl],
  ];

  return {
    subject: changeEmailVerificationSubject,
    html: replaceTokens(changeEmailVerificationHtml, replacements),
    text: replaceTokens(changeEmailVerificationText, replacements),
  };
}

export const passwordChangedSubject = "Your password was changed";

export interface RenderPasswordChangedParams {
  appUrl: string;
  cdnUrl: string;
  supportEmail: string;
}

export function renderPasswordChangedEmail(params: RenderPasswordChangedParams): RenderedEmail {
  const replacements: readonly Replacement[] = [
    [TOKENS.appUrl, params.appUrl],
    [TOKENS.cdnUrl, params.cdnUrl],
    [TOKENS.supportEmail, params.supportEmail],
  ];

  return {
    subject: passwordChangedSubject,
    html: replaceTokens(passwordChangedHtml, replacements),
    text: replaceTokens(passwordChangedText, replacements),
  };
}

export const magicLinkSubject = "Your Huglead login link";

export interface RenderMagicLinkParams {
  appUrl: string;
  cdnUrl: string;
  loginUrl: string;
}

export function renderMagicLinkEmail(params: RenderMagicLinkParams): RenderedEmail {
  const replacements: readonly Replacement[] = [
    [TOKENS.appUrl, params.appUrl],
    [TOKENS.cdnUrl, params.cdnUrl],
    [TOKENS.loginUrl, params.loginUrl],
  ];

  return {
    subject: magicLinkSubject,
    html: replaceTokens(magicLinkHtml, replacements),
    text: replaceTokens(magicLinkText, replacements),
  };
}

export const emailVerificationSubject = "Confirm your email for Huglead";

export interface RenderEmailVerificationParams {
  appUrl: string;
  cdnUrl: string;
  verifyUrl: string;
}

export function renderEmailVerificationEmail(params: RenderEmailVerificationParams): RenderedEmail {
  const replacements: readonly Replacement[] = [
    [TOKENS.appUrl, params.appUrl],
    [TOKENS.cdnUrl, params.cdnUrl],
    [TOKENS.verifyUrl, params.verifyUrl],
  ];

  return {
    subject: emailVerificationSubject,
    html: replaceTokens(emailVerificationHtml, replacements),
    text: replaceTokens(emailVerificationText, replacements),
  };
}

export const passwordResetSubject = "Reset your Huglead password";

export interface RenderPasswordResetParams {
  appUrl: string;
  cdnUrl: string;
  resetUrl: string;
}

export function renderPasswordResetEmail(params: RenderPasswordResetParams): RenderedEmail {
  const replacements: readonly Replacement[] = [
    [TOKENS.appUrl, params.appUrl],
    [TOKENS.cdnUrl, params.cdnUrl],
    [TOKENS.resetUrl, params.resetUrl],
  ];

  return {
    subject: passwordResetSubject,
    html: replaceTokens(passwordResetHtml, replacements),
    text: replaceTokens(passwordResetText, replacements),
  };
}

export interface RenderTeamInviteParams {
  appUrl: string;
  cdnUrl: string;
  acceptUrl: string;
  teamName: string;
  inviterName: string;
  role: string;
}

export function renderTeamInviteEmail(params: RenderTeamInviteParams): RenderedEmail {
  const replacements: readonly Replacement[] = [
    [TOKENS.appUrl, params.appUrl],
    [TOKENS.cdnUrl, params.cdnUrl],
    [TOKENS.acceptUrl, params.acceptUrl],
    [TOKENS.role, params.role],
  ];

  return {
    subject: `You've been invited to ${params.teamName} on Huglead`,
    html: replaceTokens(teamInviteHtml, [
      ...replacements,
      [TOKENS.teamName, escapeHtml(params.teamName)],
      [TOKENS.inviterName, escapeHtml(params.inviterName)],
    ]),
    text: replaceTokens(teamInviteText, [
      ...replacements,
      [TOKENS.teamName, params.teamName],
      [TOKENS.inviterName, params.inviterName],
    ]),
  };
}

export interface RenderPlanDowngradeDroppedParams {
  appUrl: string;
  cdnUrl: string;
  billingUrl: string;
  teamName: string;
  plan: string;
  currentPlan: string;
  date: string;
}

export function renderPlanDowngradeDroppedEmail(
  params: RenderPlanDowngradeDroppedParams,
): RenderedEmail {
  const replacements: readonly Replacement[] = [
    [TOKENS.appUrl, params.appUrl],
    [TOKENS.cdnUrl, params.cdnUrl],
    [TOKENS.billingUrl, params.billingUrl],
    [TOKENS.plan, params.plan],
    [TOKENS.currentPlan, params.currentPlan],
    [TOKENS.date, params.date],
  ];

  return {
    subject: `Your downgrade to ${params.plan} didn't apply`,
    html: replaceTokens(planDowngradeDroppedHtml, [
      ...replacements,
      [TOKENS.teamName, escapeHtml(params.teamName)],
    ]),
    text: replaceTokens(planDowngradeDroppedText, [
      ...replacements,
      [TOKENS.teamName, params.teamName],
    ]),
  };
}

export interface NewLead {
  name: string;
  source: string;
  url: string | null;
  whyNow: string | null;
}

export interface RenderNewLeadsParams {
  appUrl: string;
  cdnUrl: string;
  count: number;
  leads: readonly NewLead[];
  unsubscribeUrl: string;
}

const LEAD_SLOTS = 3;
const LINE_BREAKS_AND_CONTROLS = /[\p{Cc}\p{Zl}\p{Zp}]/gu;
const EXTRA_BLANK_LINES = /\n{3,}/g;

function onOneLine(value: string): string {
  return value.replace(LINE_BREAKS_AND_CONTROLS, " ");
}

function leadBlocks({ url, whyNow }: NewLead, index: number): string[] {
  const slot = String(index + 1);

  return [
    `lead${slot}`,
    ...(whyNow === null ? [] : [`whyNow${slot}`]),
    ...(url === null ? [] : [`link${slot}`]),
  ];
}

function leadReplacements(
  { name, source, url, whyNow }: NewLead,
  index: number,
  show: (value: string) => string,
): Replacement[] {
  const slot = String(index + 1);

  return [
    [`{{name${slot}}}`, show(name)],
    [`{{source${slot}}}`, source],
    [`{{url${slot}}}`, show(url ?? "")],
    [`{{whyNow${slot}}}`, show(whyNow ?? "")],
  ];
}

export function renderNewLeadsEmail(params: RenderNewLeadsParams): RenderedEmail {
  const leads = params.leads.slice(0, LEAD_SLOTS);
  const moreCount = params.count - leads.length;
  const blocks = new Set([...leads.flatMap(leadBlocks), ...(moreCount > 0 ? ["more"] : [])]);
  const replacements: readonly Replacement[] = [
    [TOKENS.appUrl, params.appUrl],
    [TOKENS.cdnUrl, params.cdnUrl],
    [TOKENS.moreCount, String(moreCount)],
    [TOKENS.unsubscribeUrl, params.unsubscribeUrl],
  ];
  const showInHtml = (value: string): string => escapeHtml(onOneLine(value));

  return {
    subject: params.count === 1 ? "1 new lead" : `${String(params.count)} new leads`,
    html: replaceTokens(keepBlocks(newLeadsHtml, blocks), [
      ...replacements,
      ...leads.flatMap((lead, index) => leadReplacements(lead, index, showInHtml)),
    ]),
    text: replaceTokens(keepBlocks(newLeadsText, blocks).replace(EXTRA_BLANK_LINES, "\n\n"), [
      ...replacements,
      ...leads.flatMap((lead, index) => leadReplacements(lead, index, onOneLine)),
    ]),
  };
}
