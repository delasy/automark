import { httpStatus } from "@huglead/shared/constants";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import * as z from "zod";
import type { RequestTarget } from "./session-client.js";

export const LOOPBACK_REDIRECT = "http://127.0.0.1:43111/callback";

const ClientSchema = z.object({ client_id: z.string(), application_type: z.string() });
const DecisionSchema = z.object({ redirect: z.literal(true), url: z.url() });
const SignUpSchema = z.object({ user: z.object({ id: z.string() }) });

export const TokensSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string(),
  expires_in: z.number(),
});

export const AccessClaimsSchema = z.object({
  iss: z.string(),
  aud: z.array(z.string()),
  sub: z.string(),
  azp: z.string(),
});

export type Tokens = z.infer<typeof TokensSchema>;

export interface Person {
  id: string;
  cookie: string;
}

export interface OauthClientOptions {
  app: RequestTarget;
  apiOrigin: string;
  webOrigin: string;
  namesResource?: boolean;
  resource?: string;
}

export interface AuthorizeRequest {
  clientId: string;
  verifier: string;
  redirectUri?: string;
  cookie?: string;
  scope?: string;
}

export interface Connection {
  clientId?: string;
  scope?: string;
}

export function newVerifier(): string {
  return randomBytes(32).toString("base64url");
}

export function accessClaims(token: string): z.infer<typeof AccessClaimsSchema> {
  const [, payload = ""] = token.split(".");
  return AccessClaimsSchema.parse(JSON.parse(Buffer.from(payload, "base64url").toString()));
}

export function sessionCookie(res: Response): string {
  return res.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .join("; ");
}

export function oauthTestClient({
  app,
  apiOrigin,
  webOrigin,
  namesResource = true,
  resource = `${apiOrigin}/mcp`,
}: OauthClientOptions) {
  const resourceParams: Record<string, string> = namesResource ? { resource } : {};

  async function signUp(emailDomain: string): Promise<Person> {
    const res = await app.request("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: `oauth-${randomUUID()}${emailDomain}`,
        password: "correct-horse-battery",
        name: "OAuth Person",
      }),
    });

    return { id: SignUpSchema.parse(await res.json()).user.id, cookie: sessionCookie(res) };
  }

  async function register(body: Record<string, unknown> = {}): Promise<Response> {
    return app.request("/api/auth/oauth2/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        client_name: "Test Assistant",
        redirect_uris: [LOOPBACK_REDIRECT],
        token_endpoint_auth_method: "none",
        ...body,
      }),
    });
  }

  async function registered(): Promise<z.infer<typeof ClientSchema>> {
    const res = await register();

    if (res.status !== httpStatus.CREATED) {
      throw new Error(`registration answered ${String(res.status)}`);
    }

    return ClientSchema.parse(await res.json());
  }

  async function authorize(request: AuthorizeRequest): Promise<Response> {
    const query = new URLSearchParams({
      response_type: "code",
      client_id: request.clientId,
      redirect_uri: request.redirectUri ?? LOOPBACK_REDIRECT,
      code_challenge: createHash("sha256").update(request.verifier).digest("base64url"),
      code_challenge_method: "S256",
      state: "opaque-state",
      ...(request.scope === undefined ? {} : { scope: request.scope }),
      ...resourceParams,
    });

    return app.request(`/api/auth/oauth2/authorize?${query.toString()}`, {
      headers: request.cookie === undefined ? {} : { cookie: request.cookie },
    });
  }

  async function answerConsent(cookie: string, consentPage: string): Promise<Response> {
    return app.request("/api/auth/oauth2/consent", {
      method: "POST",
      headers: { "content-type": "application/json", cookie, origin: webOrigin },
      body: JSON.stringify({ accept: true, oauth_query: new URL(consentPage).search.slice(1) }),
    });
  }

  async function agree(cookie: string, consentPage: string): Promise<URL> {
    const res = await answerConsent(cookie, consentPage);

    return new URL(DecisionSchema.parse(await res.json()).url);
  }

  async function code(
    person: Person,
    clientId: string,
    verifier: string,
    scope?: string,
  ): Promise<string> {
    const asked = await authorize({ clientId, verifier, cookie: person.cookie, scope });
    const back = await agree(person.cookie, asked.headers.get("location") ?? "");

    return z.string().parse(back.searchParams.get("code"));
  }

  async function token(form: Record<string, string>): Promise<Response> {
    return app.request("/api/auth/oauth2/token", {
      method: "POST",
      body: new URLSearchParams({ ...resourceParams, ...form }),
    });
  }

  async function trade(
    clientId: string,
    authorizationCode: string,
    verifier: string,
    redirectUri = LOOPBACK_REDIRECT,
  ): Promise<Response> {
    return token({
      grant_type: "authorization_code",
      client_id: clientId,
      code: authorizationCode,
      code_verifier: verifier,
      redirect_uri: redirectUri,
    });
  }

  async function tokensFor(person: Person, connection: Connection = {}): Promise<Tokens> {
    const clientId = connection.clientId ?? (await registered()).client_id;
    const verifier = newVerifier();
    const agreed = await code(person, clientId, verifier, connection.scope);
    const traded = await trade(clientId, agreed, verifier);

    return TokensSchema.parse(await traded.json());
  }

  async function refresh(clientId: string, refreshToken: string): Promise<Response> {
    return token({
      grant_type: "refresh_token",
      client_id: clientId,
      refresh_token: refreshToken,
    });
  }

  return {
    resource,
    signUp,
    register,
    registered,
    authorize,
    answerConsent,
    agree,
    code,
    trade,
    tokensFor,
    refresh,
  };
}
