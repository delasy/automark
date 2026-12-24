import {
  createAuth,
  type ChangeEmailConfirmationParams,
  type ChangeEmailVerificationParams,
  type EmailChangedParams,
  type MagicLinkParams,
  type UserCreatedParams,
} from "@huglead/auth";
import { prisma, repositories } from "@huglead/db";
import { accountQueryParams, routes, serverAnalyticsEvents } from "@huglead/shared/constants";
import { magicLink } from "../constants/magic-link.constant.js";
import { oauthServer } from "../constants/oauth-server.constant.js";
import { env } from "../env.js";
import { avatarService } from "../services/avatar.service.js";
import { emailService } from "../services/email.service.js";
import { runInBackground } from "./background.js";
import {
  changeEmailConfirmationThrottle,
  changeEmailVerificationThrottle,
} from "./change-email-throttle.js";
import { fetchClientMetadataResource } from "./client-metadata.js";
import { reportError, withErrorScope } from "./error-reporting.js";
import { derivedUuid } from "./idempotency.js";
import { magicLinkSendThrottle } from "./magic-link-throttle.js";
import { capturePosthogEvent } from "./posthog.js";
import { addRequestLineFields } from "./request-timing.js";

async function rehostExternalAvatar(userId: string, imageUrl: string): Promise<string | null> {
  return withErrorScope(async (scope) => {
    scope.setUser(userId);
    return avatarService.storeFromExternalUrl(userId, imageUrl);
  });
}

function reportSignup(user: UserCreatedParams): void {
  const event = serverAnalyticsEvents.userSignedUp;

  capturePosthogEvent(event, async () => ({
    distinctId: user.userId,
    uuid: derivedUuid(event, user.userId),
    timestamp: user.createdAt,
    properties: {
      invited: await repositories.teamInvite.hasUnexpiredPendingForEmail(user.email),
      method: user.method,
      $set: { email: user.email, name: user.name },
    },
  }));
}

function dispatchEmailVerification(email: string, url: string): Promise<void> {
  void Promise.resolve(emailService.sendEmailVerification(email, url)).catch((err: unknown) => {
    reportError(err, { extra: { phase: "email_verification_send" } });
  });

  return Promise.resolve();
}

async function sendThrottledChangeEmailConfirmation({
  userId,
  email,
  newEmail,
  url,
}: ChangeEmailConfirmationParams): Promise<void> {
  if (!(await changeEmailConfirmationThrottle.tryAcquire(userId))) {
    return;
  }

  await emailService.sendChangeEmailConfirmation(email, newEmail, url);
}

function dispatchChangeEmailConfirmation(params: ChangeEmailConfirmationParams): Promise<void> {
  runInBackground(sendThrottledChangeEmailConfirmation(params), {
    stage: "change-email-confirmation-send",
  });

  return Promise.resolve();
}

async function sendThrottledChangeEmailVerification({
  userId,
  newEmail,
  url,
}: ChangeEmailVerificationParams): Promise<void> {
  if (!(await changeEmailVerificationThrottle.tryAcquire(userId))) {
    return;
  }

  await emailService.sendChangeEmailVerification(newEmail, url);
}

function dispatchChangeEmailVerification(params: ChangeEmailVerificationParams): Promise<void> {
  runInBackground(sendThrottledChangeEmailVerification(params), {
    stage: "change-email-verification-send",
  });

  return Promise.resolve();
}

function dispatchEmailChanged({ email, newEmail }: EmailChangedParams): Promise<void> {
  runInBackground(emailService.sendEmailChanged(email, newEmail), { stage: "email-changed-send" });

  return Promise.resolve();
}

async function sendThrottledMagicLink({ email, url }: MagicLinkParams): Promise<void> {
  if (!(await magicLinkSendThrottle.tryAcquire(email))) {
    return;
  }

  await emailService.sendMagicLink(email, url);
}

function dispatchMagicLink(params: MagicLinkParams): Promise<void> {
  runInBackground(sendThrottledMagicLink(params), { stage: "magic-link-send" });

  return Promise.resolve();
}

export const mcpResource = `${env.BASE_URL}${oauthServer.MCP_PATH}`;

export const auth = createAuth({
  prisma,
  baseURL: env.BASE_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: env.CORS_ORIGIN.filter((it) => it !== "*"),
  cookieDomain: env.COOKIE_DOMAIN,
  turnstileSecretKey: env.TURNSTILE_SECRET_KEY,
  google:
    env.GOOGLE_OAUTH_CLIENT_ID === undefined || env.GOOGLE_OAUTH_CLIENT_SECRET === undefined
      ? null
      : { clientId: env.GOOGLE_OAUTH_CLIENT_ID, clientSecret: env.GOOGLE_OAUTH_CLIENT_SECRET },
  e2e: env.E2E,
  sendEmailVerification: ({ email, url }) => dispatchEmailVerification(email, url),
  sendChangeEmailConfirmation: dispatchChangeEmailConfirmation,
  sendChangeEmailVerification: dispatchChangeEmailVerification,
  sendEmailChanged: dispatchEmailChanged,
  emailChangeApprovalPage: `${env.APP_URL}${routes.accountApproveEmail}`,
  emailChangedCallbackURL: `${env.APP_URL}${routes.account}?${accountQueryParams.EMAIL_CHANGED}=${accountQueryParams.EMAIL_CHANGED_VALUE}`,
  sendPasswordReset: ({ email, url }) => emailService.sendPasswordReset(email, url),
  sendPasswordChanged: ({ email }) => emailService.sendPasswordChanged(email),
  sendMagicLink: dispatchMagicLink,
  magicLinkExpiresInSeconds: magicLink.EXPIRES_IN_SECONDS,
  rehostExternalAvatar,
  hostedAvatarUrlPrefix: avatarService.cdnPrefix,
  mcpResource,
  oauthLoginPage: `${env.APP_URL}${routes.oauthSignIn}`,
  oauthConsentPage: `${env.APP_URL}${routes.oauthConsent}`,
  fetchClientMetadataResource,
  onUserCreated: reportSignup,
  onSessionUser: (userId) => addRequestLineFields({ userId }),
});

runInBackground(auth.$context, { stage: "auth-init" });

export type { Session } from "@huglead/auth";
