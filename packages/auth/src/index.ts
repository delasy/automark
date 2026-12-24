import { cimd } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";
import type { ClientMetadataResourceFetch } from "@better-auth/oauth-provider";
import type { OauthRefreshToken, PrismaClient } from "@huglead/db";
import {
  GOOGLE_PROVIDER_ID,
  time,
  type ErrorCode,
  type SignupMethod,
} from "@huglead/shared/constants";
import {
  BASE_ERROR_CODES,
  betterAuth,
  type GenericEndpointContext,
  type HookEndpointContext,
} from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api";
import { verifyJWT } from "better-auth/crypto";
import { captcha, jwt, magicLink } from "better-auth/plugins";
import { createHash, randomUUID } from "node:crypto";
import * as z from "zod";
import { isHostedAvatarOrNone } from "./hosted-avatar.js";

export { requireMcpAuth } from "@better-auth/mcp";

export interface EmailVerificationParams {
  email: string;
  url: string;
}

export interface MagicLinkParams {
  email: string;
  url: string;
}

export interface ChangeEmailConfirmationParams {
  userId: string;
  email: string;
  newEmail: string;
  url: string;
}

export interface ChangeEmailVerificationParams {
  userId: string;
  newEmail: string;
  url: string;
}

export interface EmailChangedParams {
  email: string;
  newEmail: string;
}

export interface PasswordResetParams {
  email: string;
  url: string;
}

export interface PasswordChangedParams {
  email: string;
}

export interface UserCreatedParams {
  userId: string;
  email: string;
  name: string;
  createdAt: Date;
  method: SignupMethod;
}

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
}

export interface AuthConfig {
  prisma: PrismaClient;
  baseURL: string;
  secret: string;
  trustedOrigins: string[];
  cookieDomain: string;
  turnstileSecretKey: string;
  google: GoogleOAuthConfig | null;
  e2e: boolean;
  sendEmailVerification: (params: EmailVerificationParams) => Promise<void>;
  sendChangeEmailConfirmation: (params: ChangeEmailConfirmationParams) => Promise<void>;
  sendChangeEmailVerification: (params: ChangeEmailVerificationParams) => Promise<void>;
  sendEmailChanged: (params: EmailChangedParams) => Promise<void>;
  emailChangeApprovalPage: string;
  emailChangedCallbackURL: string;
  sendPasswordReset: (params: PasswordResetParams) => Promise<void>;
  sendPasswordChanged: (params: PasswordChangedParams) => Promise<void>;
  sendMagicLink: (params: MagicLinkParams) => Promise<void>;
  magicLinkExpiresInSeconds: number;
  rehostExternalAvatar: (userId: string, imageUrl: string) => Promise<string | null>;
  hostedAvatarUrlPrefix: string;
  mcpResource: string;
  oauthLoginPage: string;
  oauthConsentPage: string;
  errorPage: string;
  fetchClientMetadataResource: ClientMetadataResourceFetch;
  onUserCreated: (params: UserCreatedParams) => void;
  onSessionUser: (userId: string) => void;
  runInBackground: (task: Promise<unknown>) => void;
}

const CHANGE_PASSWORD_PATH = "/change-password";
const UPDATE_USER_PATH = "/update-user";
const RESET_PASSWORD_PATH = "/reset-password";
const VERIFY_EMAIL_PATH = "/verify-email";
const REVOKE_SESSIONS_PATH = "/revoke-sessions";
const REVOKE_OTHER_SESSIONS_PATH = "/revoke-other-sessions";
const MAGIC_LINK_SEND_PATH = "/sign-in/magic-link";
const MAGIC_LINK_VERIFY_PATH = "/magic-link/verify";
const TOKEN_PATH = "/oauth2/token";
const CONSENT_PATH = "/oauth2/consent";
const UPDATE_CONSENT_PATH = "/oauth2/update-consent";
const DELETE_CONSENT_PATH = "/oauth2/delete-consent";
const PASSWORD_RESET_IDENTIFIER_PREFIX = "reset-password:";
const EMAIL_CHANGE_APPROVAL_IDENTIFIER_PREFIX = "change-email-approval:";
const CHANGE_EMAIL_APPROVAL_REQUEST = "change-email-confirmation";
const CHANGE_EMAIL_VERIFICATION_REQUEST = "change-email-verification";
const EMAIL_LINK_EXPIRES_IN_SECONDS = time.ONE_HOUR / time.ONE_SECOND;
const SIGN_UP_EMAIL_PATH = "/sign-up/email";
const CAPTCHA_ENDPOINTS = [SIGN_UP_EMAIL_PATH, "/request-password-reset"];
const GOOGLE_LOGIN_SCOPES = ["openid", "email", "profile"];
const SESSION_COOKIE_CACHE_MAX_AGE_SECONDS = 60;
const SESSION_JWT_PATH = "/token";
const CLIENT_IP_HEADER = "cf-connecting-ip";

const SOCIAL_CALLBACK_PATH = "/callback/:id";

const INVALID_DATA: ErrorCode = "INVALID_DATA";
const FOREIGN_AVATAR_MESSAGE = "Upload a profile picture instead of linking one";
const UNAUTHORIZED: ErrorCode = "UNAUTHORIZED";

const UpdateUserImageBodySchema = z.looseObject({ image: z.unknown() });

const DeleteConsentBodySchema = z.looseObject({ id: z.string() });

const IssuedRefreshTokenSchema = z.looseObject({ refresh_token: z.string() });

const RepeatableQueryParamSchema = z.union([z.string(), z.tuple([z.string()], z.string())]);

type RepeatableQueryParam = z.infer<typeof RepeatableQueryParamSchema>;

const VerifyEmailQuerySchema = z.looseObject({
  token: RepeatableQueryParamSchema,
  callbackURL: RepeatableQueryParamSchema.optional(),
});

type VerifyEmailQuery = z.infer<typeof VerifyEmailQuerySchema>;

const VerifiedEmailBodySchema = z.looseObject({ status: z.literal(true) });

const EmailChangeTokenSchema = z.looseObject({
  email: z.string(),
  updateTo: z.string(),
  userId: z.string(),
  requestType: z.enum([CHANGE_EMAIL_APPROVAL_REQUEST, CHANGE_EMAIL_VERIFICATION_REQUEST]),
});

type EmailChangeToken = z.infer<typeof EmailChangeTokenSchema>;

interface VerifyEmailLink {
  query: Omit<VerifyEmailQuery, "token" | "callbackURL">;
  token: string;
  tokenRepeated: boolean;
  callbackURL: string | undefined;
  callbackRepeated: boolean;
  change: EmailChangeToken | null;
}

export interface RequestOverride {
  context: Record<string, unknown>;
}

interface ConsentFilter {
  id?: string;
  userId: string;
}

interface QueryParamValue {
  value: string;
  repeated: boolean;
}

async function parseEmailChangeToken(
  token: string,
  secret: string,
): Promise<EmailChangeToken | null> {
  const parsed = EmailChangeTokenSchema.safeParse(await verifyJWT<unknown>(token, secret));

  return parsed.success ? parsed.data : null;
}

function readRepeatableParam(param: RepeatableQueryParam): QueryParamValue {
  if (typeof param === "string") {
    return { value: param, repeated: false };
  }

  const [value, ...repeats] = param;
  return { value, repeated: repeats.length > 0 };
}

async function readVerifyEmailLink(
  query: unknown,
  secret: string,
): Promise<VerifyEmailLink | null> {
  const parsed = VerifyEmailQuerySchema.safeParse(query);

  if (!parsed.success) {
    return null;
  }

  const { token: tokenParam, callbackURL: callbackParam, ...rest } = parsed.data;
  const token = readRepeatableParam(tokenParam);
  const callback = callbackParam === undefined ? undefined : readRepeatableParam(callbackParam);

  return {
    query: rest,
    token: token.value,
    tokenRepeated: token.repeated,
    callbackURL: callback?.value,
    callbackRepeated: callback?.repeated ?? false,
    change: await parseEmailChangeToken(token.value, secret),
  };
}

function emailChangeVerified(returned: unknown, emailChangedCallbackURL: string): boolean {
  if (!isAPIError(returned)) {
    return VerifiedEmailBodySchema.safeParse(returned).success;
  }

  return new Headers(returned.headers).get("location") === emailChangedCallbackURL;
}

function withSearchParam(url: string, name: string, value: string): string {
  const link = new URL(url);
  link.searchParams.set(name, value);

  return link.toString();
}

function hashedToken(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}

function emailChangeApprovalIdentifier(token: string): string {
  return `${EMAIL_CHANGE_APPROVAL_IDENTIFIER_PREFIX}${hashedToken(token)}`;
}

function resolveSignupMethod(
  context: GenericEndpointContext | null | undefined,
): SignupMethod | undefined {
  if (!context) {
    return undefined;
  }

  if (context.path === SIGN_UP_EMAIL_PATH) {
    return "email";
  }

  if (context.path === SOCIAL_CALLBACK_PATH && context.params?.id === GOOGLE_PROVIDER_ID) {
    return "google";
  }

  return undefined;
}

function isRemoteHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function refuseManagement(): boolean {
  return false;
}

export async function deletePasswordResetTokens(
  prisma: Pick<PrismaClient, "verification">,
  userId: string,
): Promise<void> {
  await prisma.verification.deleteMany({
    where: { value: userId, identifier: { startsWith: PASSWORD_RESET_IDENTIFIER_PREFIX } },
  });
}

async function restartUnusedPeriod(
  prisma: Pick<PrismaClient, "oauthClient">,
  consent: ConsentFilter,
): Promise<void> {
  await prisma.oauthClient.updateMany({
    where: { clientDiscoveryId: null, consents: { some: consent } },
    data: { updatedAt: new Date() },
  });
}

async function disconnectAssistants(
  prisma: Pick<PrismaClient, "oauthClient" | "oauthConsent" | "oauthRefreshToken">,
  userId: string,
): Promise<void> {
  await restartUnusedPeriod(prisma, { userId });
  await prisma.oauthConsent.deleteMany({ where: { userId } });
  await prisma.oauthRefreshToken.deleteMany({ where: { userId } });
}

async function agreedBefore(
  prisma: Pick<PrismaClient, "oauthConsent">,
  { clientId, createdAt, userId }: Pick<OauthRefreshToken, "clientId" | "createdAt" | "userId">,
): Promise<boolean> {
  const count = await prisma.oauthConsent.count({
    where: {
      userId,
      clientId,
      createdAt: { lt: new Date(createdAt.getTime() + time.ONE_SECOND) },
    },
  });

  return count > 0;
}

async function readStoredSession(ctx: GenericEndpointContext) {
  return getSessionFromCtx(ctx, { disableCookieCache: true, disableRefresh: true });
}

type StoredSession = Awaited<ReturnType<typeof readStoredSession>>;

async function requireStoredSession(
  ctx: GenericEndpointContext,
): Promise<NonNullable<StoredSession>> {
  const session = await readStoredSession(ctx);

  if (session === null) {
    throw APIError.from("UNAUTHORIZED", { code: UNAUTHORIZED, message: "Unauthorized" });
  }

  return session;
}

export const createAuth = (config: AuthConfig) => {
  const beforeUpdateUser = (ctx: GenericEndpointContext) => {
    const body = UpdateUserImageBodySchema.safeParse(ctx.body);

    if (!body.success || isHostedAvatarOrNone(body.data.image, config.hostedAvatarUrlPrefix)) {
      return;
    }

    throw APIError.from("BAD_REQUEST", { code: INVALID_DATA, message: FOREIGN_AVATAR_MESSAGE });
  };

  const beforeDeleteConsent = async (ctx: GenericEndpointContext) => {
    const { user } = await requireStoredSession(ctx);
    const body = DeleteConsentBodySchema.safeParse(ctx.body);

    if (body.success) {
      await restartUnusedPeriod(config.prisma, { id: body.data.id, userId: user.id });
    }
  };

  const redirectInvalidEmailChangeLink = (ctx: GenericEndpointContext) =>
    ctx.redirect(
      withSearchParam(config.emailChangedCallbackURL, "error", BASE_ERROR_CODES.INVALID_TOKEN.code),
    );

  const invalidLinkRefusal = (ctx: GenericEndpointContext, callbackURL: string | undefined) =>
    callbackURL !== undefined &&
    ctx.context.isTrustedOrigin(callbackURL, { allowRelativePaths: true })
      ? ctx.redirect(
          withSearchParam(
            new URL(callbackURL, config.baseURL).toString(),
            "error",
            BASE_ERROR_CODES.INVALID_TOKEN.code,
          ),
        )
      : APIError.from("UNAUTHORIZED", BASE_ERROR_CODES.INVALID_TOKEN);

  const collapseVerificationLink = (ctx: GenericEndpointContext, link: VerifyEmailLink) => {
    const { query, token, tokenRepeated, callbackURL, callbackRepeated } = link;

    if (tokenRepeated) {
      throw invalidLinkRefusal(ctx, callbackURL);
    }

    return callbackRepeated ? { context: { query: { ...query, token, callbackURL } } } : undefined;
  };

  const consumeEmailChangeApproval = async (
    ctx: GenericEndpointContext,
    token: string,
    callbackURL: string | undefined,
    approval: EmailChangeToken,
    session: StoredSession,
  ) => {
    if (session !== null && session.user.id !== approval.userId) {
      return;
    }

    const { count } = await config.prisma.verification.deleteMany({
      where: { identifier: emailChangeApprovalIdentifier(token) },
    });

    if (count > 0) {
      return;
    }

    throw invalidLinkRefusal(ctx, callbackURL);
  };

  const checkVerifyEmailLink = async (
    ctx: GenericEndpointContext,
    link: VerifyEmailLink,
    session: StoredSession,
  ) => {
    const { query, token, tokenRepeated, callbackURL, callbackRepeated, change } = link;

    if (change === null) {
      return collapseVerificationLink(ctx, link);
    }

    if (tokenRepeated) {
      throw redirectInvalidEmailChangeLink(ctx);
    }

    if (change.requestType === CHANGE_EMAIL_APPROVAL_REQUEST) {
      if (callbackRepeated) {
        throw redirectInvalidEmailChangeLink(ctx);
      }

      await consumeEmailChangeApproval(ctx, token, callbackURL, change, session);
      return undefined;
    }

    return callbackURL === undefined
      ? undefined
      : { context: { query: { ...query, token, callbackURL: config.emailChangedCallbackURL } } };
  };

  const beforeVerifyEmail = async (
    ctx: GenericEndpointContext,
  ): Promise<RequestOverride | undefined> => {
    const link = await readVerifyEmailLink(ctx.query, config.secret);

    if (link === null) {
      return undefined;
    }

    const session = await readStoredSession(ctx);
    const checked = await checkVerifyEmailLink(ctx, link, session);

    return session === null
      ? { context: { ...checked?.context, headers: new Headers({ cookie: "" }) } }
      : checked;
  };

  const afterVerifyEmail = async (ctx: HookEndpointContext) => {
    const change = (await readVerifyEmailLink(ctx.query, config.secret))?.change;

    if (
      change?.requestType !== CHANGE_EMAIL_VERIFICATION_REQUEST ||
      !emailChangeVerified(ctx.context.returned, config.emailChangedCallbackURL)
    ) {
      return;
    }

    const confirmingSessionToken = ctx.context.session?.session.token;
    const kept = confirmingSessionToken === undefined ? [] : [confirmingSessionToken];

    await Promise.all([
      config.prisma.session.deleteMany({
        where: { userId: change.userId, token: { notIn: kept } },
      }),
      deletePasswordResetTokens(config.prisma, change.userId),
    ]);
    await disconnectAssistants(config.prisma, change.userId);
    await config.sendEmailChanged({ email: change.email, newEmail: change.updateTo });
  };

  const afterChangePassword = (ctx: HookEndpointContext) => {
    const user = ctx.context.session?.user;

    if (isAPIError(ctx.context.returned) || !user) {
      return;
    }

    void config.sendPasswordChanged({ email: user.email });
  };

  const afterRevokeSessions = async (ctx: HookEndpointContext) => {
    const userId = ctx.context.session?.user.id;

    if (isAPIError(ctx.context.returned) || userId === undefined) {
      return;
    }

    await disconnectAssistants(config.prisma, userId);
  };

  const afterToken = async (ctx: HookEndpointContext) => {
    const issued = IssuedRefreshTokenSchema.safeParse(ctx.context.returned);

    if (!issued.success) {
      return;
    }

    const token = hashedToken(issued.data.refresh_token);
    const stored = await config.prisma.oauthRefreshToken.findUnique({ where: { token } });

    if (stored !== null && (await agreedBefore(config.prisma, stored))) {
      return;
    }

    await config.prisma.oauthRefreshToken.deleteMany({ where: { token } });
    throw new APIError("BAD_REQUEST", {
      error: "invalid_grant",
      error_description: "this assistant was disconnected",
    });
  };

  const plugins = [
    magicLink({
      disableSignUp: true,
      storeToken: "hashed",
      expiresIn: config.magicLinkExpiresInSeconds,
      sendMagicLink: ({ email, url }) => config.sendMagicLink({ email, url }),
    }),
    ...(config.e2e
      ? []
      : [
          captcha({
            provider: "cloudflare-turnstile",
            secretKey: config.turnstileSecretKey,
            endpoints: CAPTCHA_ENDPOINTS,
          }),
        ]),
    jwt({ disableSettingJwtHeader: true }),
    mcp({
      resource: config.mcpResource,
      loginPage: config.oauthLoginPage,
      consentPage: config.oauthConsentPage,
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      clientRegistrationDefaultApplicationType: "infer",
      grantTypes: ["authorization_code", "refresh_token"],
      clientPrivileges: refuseManagement,
      resourcePrivileges: refuseManagement,
      rateLimit: {
        token: false,
        authorize: false,
        introspect: false,
        revoke: false,
        register: false,
        userinfo: false,
      },
    }),
    cimd({
      metadataProfile: "mcp-2026-07-28",
      fetchClientMetadataResource: config.fetchClientMetadataResource,
    }),
  ];

  return betterAuth({
    baseURL: config.baseURL,
    secret: config.secret,
    trustedOrigins: config.trustedOrigins,
    disabledPaths: [SESSION_JWT_PATH],
    rateLimit: {
      customRules: {
        "/oauth2/**": false,
        "/jwks": false,
        "/.well-known/**": false,
        [MAGIC_LINK_SEND_PATH]: false,
      },
    },
    onAPIError: { errorURL: config.errorPage },
    database: prismaAdapter(config.prisma, {
      provider: "sqlite",
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: false,
      autoSignIn: true,
      minPasswordLength: 8,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await config.sendPasswordReset({ email: user.email, url });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      expiresIn: EMAIL_LINK_EXPIRES_IN_SECONDS,
      sendVerificationEmail: async ({ user, url, token }) => {
        if ((await parseEmailChangeToken(token, config.secret)) !== null) {
          await config.sendChangeEmailVerification({
            userId: user.id,
            newEmail: user.email,
            url: withSearchParam(url, "callbackURL", config.emailChangedCallbackURL),
          });
          return;
        }

        await config.sendEmailVerification({ email: user.email, url });
      },
    },
    socialProviders:
      config.google === null
        ? {}
        : {
            google: {
              clientId: config.google.clientId,
              clientSecret: config.google.clientSecret,
              scope: GOOGLE_LOGIN_SCOPES,
              disableImplicitSignUp: true,
            },
          },
    account: {
      accountLinking: {
        enabled: true,
        disableImplicitLinking: true,
        allowUnlinkingAll: true,
        allowDifferentEmails: true,
      },
    },
    user: {
      changeEmail: {
        enabled: true,
        sendChangeEmailConfirmation: async ({ user, newEmail, token }) => {
          await config.prisma.verification.create({
            data: {
              id: randomUUID(),
              identifier: emailChangeApprovalIdentifier(token),
              value: user.id,
              expiresAt: new Date(Date.now() + EMAIL_LINK_EXPIRES_IN_SECONDS * time.ONE_SECOND),
            },
          });
          await config.sendChangeEmailConfirmation({
            userId: user.id,
            email: user.email,
            newEmail,
            url: withSearchParam(config.emailChangeApprovalPage, "token", token),
          });
        },
      },
      deleteUser: {
        enabled: false,
      },
    },
    session: {
      cookieCache: {
        enabled: true,
        maxAge: SESSION_COOKIE_CACHE_MAX_AGE_SECONDS,
      },
    },
    plugins,
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        switch (ctx.path) {
          case UPDATE_USER_PATH:
            await requireStoredSession(ctx);
            return beforeUpdateUser(ctx);
          case CHANGE_PASSWORD_PATH:
            return { context: { body: { revokeOtherSessions: true } } };
          case VERIFY_EMAIL_PATH:
            return beforeVerifyEmail(ctx);
          case CONSENT_PATH:
          case UPDATE_CONSENT_PATH:
            await requireStoredSession(ctx);
            return undefined;
          case DELETE_CONSENT_PATH:
            return beforeDeleteConsent(ctx);
          default:
            return undefined;
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        const userId = ctx.context.newSession?.user.id ?? ctx.context.session?.user.id;

        if (userId !== undefined) {
          config.onSessionUser(userId);
        }

        switch (ctx.path) {
          case VERIFY_EMAIL_PATH:
            return afterVerifyEmail(ctx);
          case CHANGE_PASSWORD_PATH:
            return afterChangePassword(ctx);
          case REVOKE_SESSIONS_PATH:
          case REVOKE_OTHER_SESSIONS_PATH:
            return afterRevokeSessions(ctx);
          case TOKEN_PATH:
            return afterToken(ctx);
          default:
            return undefined;
        }
      }),
    },
    databaseHooks: {
      verification: {
        delete: {
          before: async (verification, context) => {
            if (
              context?.path !== RESET_PASSWORD_PATH ||
              !verification.identifier.startsWith(PASSWORD_RESET_IDENTIFIER_PREFIX) ||
              verification.expiresAt <= new Date()
            ) {
              return;
            }

            await context.context.internalAdapter.deleteUserSessions(verification.value);
            await disconnectAssistants(config.prisma, verification.value);
          },
        },
      },
      account: {
        update: {
          before: async (_account, context) => {
            const userId =
              context?.path === CHANGE_PASSWORD_PATH ? context.context.session?.user.id : undefined;

            if (userId !== undefined) {
              await disconnectAssistants(config.prisma, userId);
            }
          },
        },
      },
      user: {
        create: {
          before: async (user) => ({
            data: config.e2e ? { ...user, emailVerified: true } : user,
          }),
          after: async (user, context) => {
            const method = resolveSignupMethod(context);

            if (method !== undefined) {
              config.onUserCreated({
                userId: user.id,
                email: user.email,
                name: user.name,
                createdAt: user.createdAt,
                method,
              });
            }

            const image = user.image;

            if (!image || !isRemoteHttpUrl(image)) {
              return;
            }

            await config.rehostExternalAvatar(user.id, image);
          },
        },
        update: {
          after: async (user, context) => {
            if (context?.path === MAGIC_LINK_VERIFY_PATH) {
              await disconnectAssistants(config.prisma, user.id);
            }
          },
        },
      },
    },
    advanced: {
      backgroundTasks: { handler: config.runInBackground },
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
      crossSubDomainCookies: {
        enabled: true,
        domain: config.cookieDomain,
      },
    },
  });
};

export type Auth = ReturnType<typeof createAuth>;
export type Session = Auth["$Infer"]["Session"];
