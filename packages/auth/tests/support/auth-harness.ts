import type { PrismaClient } from "@huglead/db";
import { accountQueryParams, routes, time } from "@huglead/shared/constants";
import { createHash, randomBytes } from "node:crypto";
import * as z from "zod";
import { createAuth, type Auth, type UserCreatedParams } from "../../src/index.js";

const SessionSchema = z.object({ user: z.object({ email: z.string() }) }).nullable();
const RegisteredClientSchema = z.object({ client_id: z.string() });
export const ConsentDecisionSchema = z.object({ url: z.url() });
const RefreshTokenSchema = z.object({ refresh_token: z.string() });

export const API_ORIGIN = "http://api.huglead.test";
export const APP_ORIGIN = "http://app.huglead.test";
export const EMAIL_CHANGE_APPROVAL_PAGE = `${APP_ORIGIN}/account/approve-email`;
export const EMAIL_CHANGED_URL = `${APP_ORIGIN}${routes.account}?${accountQueryParams.EMAIL_CHANGED}=${accountQueryParams.EMAIL_CHANGED_VALUE}`;
export const OAUTH_ERROR_PAGE = `${APP_ORIGIN}${routes.oauthError}`;
export const COOKIE_DOMAIN = "huglead.test";
export const HOSTED_AVATAR_URL_PREFIX = "https://cdn.huglead.test/";
const MCP_RESOURCE = "https://api.huglead.test/mcp";
const ASSISTANT_REDIRECT = "http://127.0.0.1:43111/callback";
export const PASSWORD = "correct-horse-battery";
export const NEW_PASSWORD = "reset-password-1";
const MAGIC_LINK_EXPIRES_IN_SECONDS = time.FIVE_MINUTES / time.ONE_SECOND;

interface SentLink {
  to: string;
  url: string;
}

interface SentChangeConfirmation extends SentLink {
  newEmail: string;
}

interface SentEmailChanged {
  to: string;
  newEmail: string;
}

interface RehostRequest {
  userId: string;
  imageUrl: string;
}

interface Outbox {
  verification: SentLink[];
  changeEmailConfirmation: SentChangeConfirmation[];
  changeEmailVerification: SentLink[];
  emailChanged: SentEmailChanged[];
  passwordReset: SentLink[];
  passwordChanged: string[];
  magicLink: SentLink[];
  rehosted: RehostRequest[];
  signups: UserCreatedParams[];
  sessionUsers: string[];
}

export interface AuthHarnessOptions {
  e2e: boolean;
  googleEnabled?: boolean;
}

export interface AuthHarness {
  auth: Auth;
  outbox: Outbox;
}

export function createAuthHarness(prisma: PrismaClient, options: AuthHarnessOptions): AuthHarness {
  const outbox: Outbox = {
    verification: [],
    changeEmailConfirmation: [],
    changeEmailVerification: [],
    emailChanged: [],
    passwordReset: [],
    passwordChanged: [],
    magicLink: [],
    rehosted: [],
    signups: [],
    sessionUsers: [],
  };
  const background: Array<Promise<unknown>> = [];

  const auth = createAuth({
    prisma,
    baseURL: API_ORIGIN,
    secret: "auth-package-test-secret-0123456789abcdef",
    trustedOrigins: [APP_ORIGIN],
    cookieDomain: COOKIE_DOMAIN,
    turnstileSecretKey: "turnstile-test-secret",
    google:
      options.googleEnabled === false
        ? null
        : { clientId: "google-client-id", clientSecret: "google-client-secret" },
    e2e: options.e2e,
    sendEmailVerification: async ({ email, url }) => {
      outbox.verification.push({ to: email, url });
    },
    sendChangeEmailConfirmation: async ({ email, newEmail, url }) => {
      outbox.changeEmailConfirmation.push({ to: email, newEmail, url });
    },
    sendChangeEmailVerification: async ({ newEmail, url }) => {
      outbox.changeEmailVerification.push({ to: newEmail, url });
    },
    sendEmailChanged: async ({ email, newEmail }) => {
      outbox.emailChanged.push({ to: email, newEmail });
    },
    emailChangeApprovalPage: EMAIL_CHANGE_APPROVAL_PAGE,
    emailChangedCallbackURL: EMAIL_CHANGED_URL,
    sendPasswordReset: async ({ email, url }) => {
      outbox.passwordReset.push({ to: email, url });
    },
    sendPasswordChanged: async ({ email }) => {
      outbox.passwordChanged.push(email);
    },
    sendMagicLink: async ({ email, url }) => {
      outbox.magicLink.push({ to: email, url });
    },
    magicLinkExpiresInSeconds: MAGIC_LINK_EXPIRES_IN_SECONDS,
    rehostExternalAvatar: async (userId, imageUrl) => {
      outbox.rehosted.push({ userId, imageUrl });
      return null;
    },
    hostedAvatarUrlPrefix: HOSTED_AVATAR_URL_PREFIX,
    mcpResource: MCP_RESOURCE,
    oauthLoginPage: `${APP_ORIGIN}${routes.oauthSignIn}`,
    oauthConsentPage: `${APP_ORIGIN}${routes.oauthConsent}`,
    errorPage: OAUTH_ERROR_PAGE,
    fetchClientMetadataResource: async () => {
      throw new Error("no test here fetches client metadata");
    },
    onUserCreated: (params) => {
      outbox.signups.push(params);
    },
    onSessionUser: (userId) => {
      outbox.sessionUsers.push(userId);
    },
    runInBackground: (task) => {
      background.push(task);
    },
  });

  const handler: Auth["handler"] = async (request) => {
    const res = await auth.handler(request);

    while (background.length > 0) {
      await Promise.all(background.splice(0));
    }

    return res;
  };

  return { auth: { ...auth, handler }, outbox };
}

export function approvalPageClick(approvalLink: string): string {
  const approve = new URL(`${API_ORIGIN}/api/auth/verify-email`);
  approve.searchParams.set("token", new URL(approvalLink).searchParams.get("token") ?? "");

  return approve.toString();
}

let emailCounter = 0;

export function uniqueEmail(label: string): string {
  emailCounter += 1;
  return `${label}-${emailCounter}-${Date.now()}@example.com`;
}

export class Browser {
  private readonly cookies = new Map<string, string>();

  public constructor(private readonly auth: Auth) {}

  public async post(path: string, body: unknown, headers: Record<string, string> = {}) {
    return this.send(`${API_ORIGIN}/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  }

  public async postForm(path: string, form: Record<string, string>) {
    return this.send(`${API_ORIGIN}/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(form).toString(),
    });
  }

  public async get(pathOrUrl: string, headers: Record<string, string> = {}) {
    const url = pathOrUrl.startsWith("http") ? pathOrUrl : `${API_ORIGIN}/api/auth${pathOrUrl}`;
    return this.send(url, { method: "GET", headers });
  }

  public async sessionEmail(): Promise<string | null> {
    return this.readSessionEmail("/get-session");
  }

  public async storedSessionEmail(): Promise<string | null> {
    return this.readSessionEmail("/get-session?disableCookieCache=true");
  }

  private async readSessionEmail(path: string): Promise<string | null> {
    const res = await this.get(path);
    const session = SessionSchema.parse(await res.json());

    return session?.user.email ?? null;
  }

  private async send(url: string, init: RequestInit): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set("origin", APP_ORIGIN);

    if (this.cookies.size > 0) {
      headers.set(
        "cookie",
        [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; "),
      );
    }

    const res = await this.auth.handler(new Request(url, { ...init, headers }));

    for (const header of res.headers.getSetCookie()) {
      this.store(header);
    }

    return res;
  }

  private store(header: string): void {
    const [pair = "", ...attributes] = header.split(";");
    const separator = pair.indexOf("=");
    const name = pair.slice(0, separator).trim();
    const value = pair.slice(separator + 1).trim();
    const expired = attributes.some((it) => it.trim().toLowerCase() === "max-age=0");

    if (expired || value === "") {
      this.cookies.delete(name);
      return;
    }

    this.cookies.set(name, value);
  }
}

export async function passwordResetToken(auth: AuthHarness, email: string): Promise<string | null> {
  const browser = new Browser(auth.auth);

  await browser.post("/request-password-reset", { email, redirectTo: `${APP_ORIGIN}/reset` });
  const link = auth.outbox.passwordReset.find((it) => it.to === email);
  const redirect = await browser.get(link?.url ?? "");

  return new URL(redirect.headers.get("location") ?? APP_ORIGIN).searchParams.get("token");
}

export async function resetPassword(
  auth: AuthHarness,
  token: string | null,
  newPassword = NEW_PASSWORD,
): Promise<Response> {
  return new Browser(auth.auth).post("/reset-password", { token, newPassword });
}

export interface Assistant {
  clientId: string;
  refreshToken: string;
}

export async function askToConnect(
  browser: Browser,
  clientId: string,
  verifier: string,
): Promise<URL> {
  const query = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: ASSISTANT_REDIRECT,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    resource: MCP_RESOURCE,
  });
  const res = await browser.get(`/oauth2/authorize?${query.toString()}`);

  return new URL(res.headers.get("location") ?? "");
}

export async function answerConsent(
  browser: Browser,
  consentPage: URL,
  accept: boolean,
): Promise<Response> {
  return browser.post("/oauth2/consent", { accept, oauth_query: consentPage.search.slice(1) });
}

export function newVerifier(): string {
  return randomBytes(32).toString("base64url");
}

export async function connectAssistant(auth: AuthHarness, person: Browser): Promise<Assistant> {
  const server = new Browser(auth.auth);
  const registered = await server.post("/oauth2/register", {
    client_name: "Test Assistant",
    redirect_uris: [ASSISTANT_REDIRECT],
    token_endpoint_auth_method: "none",
  });
  const { client_id: clientId } = RegisteredClientSchema.parse(await registered.json());
  const verifier = newVerifier();
  const consentPage = await askToConnect(person, clientId, verifier);
  const agreed = await answerConsent(person, consentPage, true);
  const { url } = ConsentDecisionSchema.parse(await agreed.json());
  const traded = await server.postForm("/oauth2/token", {
    grant_type: "authorization_code",
    client_id: clientId,
    code: new URL(url).searchParams.get("code") ?? "",
    code_verifier: verifier,
    redirect_uri: ASSISTANT_REDIRECT,
    resource: MCP_RESOURCE,
  });

  return { clientId, refreshToken: RefreshTokenSchema.parse(await traded.json()).refresh_token };
}

export async function refreshAssistant(auth: AuthHarness, assistant: Assistant): Promise<Response> {
  return new Browser(auth.auth).postForm("/oauth2/token", {
    grant_type: "refresh_token",
    client_id: assistant.clientId,
    refresh_token: assistant.refreshToken,
    resource: MCP_RESOURCE,
  });
}
