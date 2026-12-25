import { httpStatus, routes, time } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import type { LookupAddress } from "node:dns";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { settleBackgroundWork } from "../helpers/cloudflare-workers.js";
import { captureConsoleLines } from "../helpers/console-lines.js";
import { answerFetch, installFetchRoutes, routeFetch } from "../helpers/fetch-routes.js";
import {
  accessClaims,
  LOOPBACK_REDIRECT,
  newVerifier,
  oauthTestClient,
  TokensSchema,
} from "../helpers/oauth-client.js";

const mockLookup = vi.hoisted(() => vi.fn<() => Promise<LookupAddress[]>>());

vi.mock("node:dns/promises", () => ({ lookup: mockLookup }));

const { app } = await import("../../src/app.js");
const { Prisma, prisma } = await import("@huglead/db");
const { env } = await import("../../src/env.js");
const { deleteUnusedOauthClients } = await import("../../src/lib/oauth-client-cleanup.js");

const TEST_EMAIL_DOMAIN = "@oauth-server.test";
const ASSISTANT_ORIGIN = "https://assistant.example";
const ASSISTANT_REDIRECT = `${ASSISTANT_ORIGIN}/oauth/callback`;
const METADATA_LIMIT_BYTES = 5 * 1024;
const ISSUER = `${env.BASE_URL}/api/auth`;
const ERROR_PAGE = `${env.APP_URL}${routes.oauthError}`;
const RESOURCE_METADATA_PATH = "/.well-known/oauth-protected-resource/mcp";

const [webOrigin = env.APP_URL] = env.CORS_ORIGIN;

const ErrorSchema = z.object({ error: z.string() });
const ClientIdSchema = z.object({ client_id: z.string() });
const ResourceMetadataSchema = z.object({
  resource: z.string(),
  authorization_servers: z.tuple([z.string()]),
});
const IssuerMetadataSchema = z.object({
  issuer: z.string(),
  client_id_metadata_document_supported: z.boolean(),
  token_endpoint_auth_methods_supported: z.array(z.string()),
  code_challenge_methods_supported: z.array(z.string()),
  grant_types_supported: z.array(z.string()),
  registration_endpoint: z.string(),
});

const assistant = oauthTestClient({ app, apiOrigin: env.BASE_URL, webOrigin });

interface MetadataDocument {
  body: Record<string, unknown>;
  url: string;
}

function metadataDocument(): MetadataDocument {
  const url = `${ASSISTANT_ORIGIN}/oauth/${randomUUID()}.json`;

  return {
    url,
    body: {
      client_id: url,
      client_name: "Document Assistant",
      redirect_uris: [ASSISTANT_REDIRECT],
      token_endpoint_auth_method: "none",
    },
  };
}

async function authorizeWithDocument(url: string): Promise<Response> {
  return assistant.authorize({
    clientId: url,
    verifier: newVerifier(),
    redirectUri: ASSISTANT_REDIRECT,
  });
}

async function storedClients(clientId: string): Promise<number> {
  return prisma.oauthClient.count({ where: { clientId } });
}

async function storedTokens(clientId: string): Promise<number> {
  const [access, refresh] = await Promise.all([
    prisma.oauthAccessToken.count({ where: { clientId } }),
    prisma.oauthRefreshToken.count({ where: { clientId } }),
  ]);

  return access + refresh;
}

async function errorOf(res: Response): Promise<string> {
  return ErrorSchema.parse(await res.json()).error;
}

beforeEach(() => {
  installFetchRoutes();
  mockLookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
});

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await prisma.user.deleteMany({ where: { email: { endsWith: TEST_EMAIL_DOMAIN } } });
  await prisma.oauthClient.deleteMany({});
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("finding sign-in from the MCP address (integration)", () => {
  it("leads from the resource to the issuer, which lists what assistants without a secret need", async () => {
    const found = ResourceMetadataSchema.parse(
      await (await app.request(RESOURCE_METADATA_PATH)).json(),
    );

    expect(found).toEqual({
      resource: `${env.BASE_URL}/mcp`,
      authorization_servers: [ISSUER],
    });

    const issuer = new URL(found.authorization_servers[0]);
    const listed = IssuerMetadataSchema.parse(
      await (await app.request(`/.well-known/oauth-authorization-server${issuer.pathname}`)).json(),
    );

    expect(listed).toMatchObject({
      issuer: ISSUER,
      client_id_metadata_document_supported: true,
      code_challenge_methods_supported: ["S256"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      registration_endpoint: `${ISSUER}/oauth2/register`,
    });
    expect(listed.token_endpoint_auth_methods_supported).toContain("none");
  });

  it.each(["/.well-known/oauth-protected-resource", "/api/auth/.well-known/openid-configuration"])(
    "answers %s too",
    async (path) => {
      expect((await app.request(path)).status).toBe(httpStatus.OK);
    },
  );
});

describe("a self-registered assistant (integration)", () => {
  it("trades its code for tokens meant for the MCP address and keeps refreshing after sign-out", async () => {
    const person = await assistant.signUp(TEST_EMAIL_DOMAIN);
    const client = await assistant.registered();
    const verifier = newVerifier();
    const asked = await assistant.authorize({
      clientId: client.client_id,
      verifier,
      cookie: person.cookie,
    });
    const consentPage = asked.headers.get("location") ?? "";

    expect(client.application_type).toBe("native");
    expect(consentPage.startsWith(`${env.APP_URL}${routes.oauthConsent}?`)).toBe(true);

    const back = await assistant.agree(person.cookie, consentPage);

    expect(`${back.origin}${back.pathname}`).toBe(LOOPBACK_REDIRECT);
    expect(back.searchParams.get("state")).toBe("opaque-state");

    const traded = await assistant.trade(
      client.client_id,
      back.searchParams.get("code") ?? "",
      verifier,
    );
    const tokens = TokensSchema.parse(await traded.json());
    const claims = accessClaims(tokens.access_token);

    expect(claims).toMatchObject({ iss: ISSUER, sub: person.id, azp: client.client_id });
    expect(claims.aud).toContain(assistant.resource);

    const signedOut = await app.request("/api/auth/sign-out", {
      method: "POST",
      headers: { cookie: person.cookie, origin: webOrigin },
    });

    expect(signedOut.status).toBe(httpStatus.OK);
    expect(await prisma.session.count({ where: { userId: person.id } })).toBe(0);

    const refreshed = await assistant.refresh(client.client_id, tokens.refresh_token);
    const next = TokensSchema.parse(await refreshed.json());

    expect(accessClaims(next.access_token).aud).toContain(assistant.resource);
  });

  it("sends a signed-out person to our sign-in page", async () => {
    const client = await assistant.registered();
    const res = await assistant.authorize({ clientId: client.client_id, verifier: newVerifier() });

    expect(res.status).toBe(httpStatus.FOUND);
    expect(res.headers.get("location")?.startsWith(`${env.APP_URL}${routes.oauthSignIn}?`)).toBe(
      true,
    );
  });

  it("gets its next code without asking a person who already agreed", async () => {
    const person = await assistant.signUp(TEST_EMAIL_DOMAIN);
    const { client_id: clientId } = await assistant.registered();
    await assistant.code(person, clientId, newVerifier());

    const again = await assistant.authorize({
      clientId,
      verifier: newVerifier(),
      cookie: person.cookie,
    });
    const back = new URL(again.headers.get("location") ?? "");

    expect(`${back.origin}${back.pathname}`).toBe(LOOPBACK_REDIRECT);
    expect(back.searchParams.get("code")).not.toBeNull();
  });

  it("is refused an answer to a request older than ten minutes, and gets no consent", async () => {
    const person = await assistant.signUp(TEST_EMAIL_DOMAIN);
    const { client_id: clientId } = await assistant.registered();
    const asked = await assistant.authorize({
      clientId,
      verifier: newVerifier(),
      cookie: person.cookie,
    });

    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + time.TEN_MINUTES + time.TEN_SECONDS });
    const answered = await assistant.answerConsent(
      person.cookie,
      asked.headers.get("location") ?? "",
    );

    expect(answered.status).toBe(httpStatus.BAD_REQUEST);
    expect(await errorOf(answered)).toBe("invalid_signature");
    expect(await prisma.oauthConsent.count({ where: { clientId } })).toBe(0);
  });

  it("refuses a code used twice", async () => {
    const person = await assistant.signUp(TEST_EMAIL_DOMAIN);
    const { client_id: clientId } = await assistant.registered();
    const verifier = newVerifier();
    const code = await assistant.code(person, clientId, verifier);

    expect((await assistant.trade(clientId, code, verifier)).status).toBe(httpStatus.OK);

    const replay = await assistant.trade(clientId, code, verifier);

    expect(replay.status).toBe(httpStatus.BAD_REQUEST);
    expect(await errorOf(replay)).toBe("invalid_grant");
  });

  it("refuses a wrong code verifier and issues nothing", async () => {
    const person = await assistant.signUp(TEST_EMAIL_DOMAIN);
    const { client_id: clientId } = await assistant.registered();
    const code = await assistant.code(person, clientId, newVerifier());
    const res = await assistant.trade(clientId, code, newVerifier());

    expect(res.ok).toBe(false);
    expect(await errorOf(res)).toBe("invalid_grant");
    expect(await storedTokens(clientId)).toBe(0);
  });

  it("refuses a return address that was not registered, when asking and when trading", async () => {
    const person = await assistant.signUp(TEST_EMAIL_DOMAIN);
    const { client_id: clientId } = await assistant.registered();
    const verifier = newVerifier();
    const elsewhere = "https://elsewhere.example/callback";
    const asked = await assistant.authorize({
      clientId,
      verifier,
      redirectUri: elsewhere,
      cookie: person.cookie,
    });

    expect(asked.headers.get("location")?.startsWith(`${ERROR_PAGE}?`)).toBe(true);

    const code = await assistant.code(person, clientId, verifier);
    const res = await assistant.trade(clientId, code, verifier, elsewhere);

    expect(res.ok).toBe(false);
    expect(await storedTokens(clientId)).toBe(0);
  });

  it("ends on our error page when it is unknown", async () => {
    const asked = await assistant.authorize({
      clientId: "never-registered",
      verifier: newVerifier(),
    });

    expect(asked.status).toBe(httpStatus.FOUND);
    expect(asked.headers.get("location")?.startsWith(`${ERROR_PAGE}?`)).toBe(true);
  });

  it("does not hold up a sign-out while its logout address is slow", async () => {
    const logoutUrl = `${ASSISTANT_ORIGIN}/logout`;
    const slow = Promise.withResolvers<Response>();
    const received: string[] = [];
    routeFetch(logoutUrl, async (request) => {
      received.push(await request.text());
      return slow.promise;
    });
    const person = await assistant.signUp(TEST_EMAIL_DOMAIN);
    const client = await assistant.register({ backchannel_logout_uri: logoutUrl });
    const { client_id: clientId } = ClientIdSchema.parse(await client.json());
    await assistant.tokensFor(person, { clientId });

    const signedOut = await app.request("/api/auth/sign-out", {
      method: "POST",
      headers: { cookie: person.cookie, origin: webOrigin },
    });

    expect(signedOut.status).toBe(httpStatus.OK);
    slow.resolve(new Response());
    await settleBackgroundWork();
    expect(received).toHaveLength(1);
    expect(new URLSearchParams(received[0]).has("logout_token")).toBe(true);
  });

  it("cannot register for a grant that needs no person", async () => {
    const res = await assistant.register({
      grant_types: ["client_credentials"],
      token_endpoint_auth_method: "client_secret_post",
    });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
  });

  it("loses its tokens and consent when the person's account is deleted", async () => {
    const person = await assistant.signUp(TEST_EMAIL_DOMAIN);
    const { client_id: clientId } = await assistant.registered();
    const verifier = newVerifier();
    const code = await assistant.code(person, clientId, verifier);
    const tokens = TokensSchema.parse(
      await (await assistant.trade(clientId, code, verifier)).json(),
    );

    await prisma.user.delete({ where: { id: person.id } });

    expect((await assistant.refresh(clientId, tokens.refresh_token)).ok).toBe(false);
    expect(await storedTokens(clientId)).toBe(0);
    expect(await prisma.oauthConsent.count({ where: { clientId } })).toBe(0);
    expect(await storedClients(clientId)).toBe(1);
  });
});

describe("assistants nobody uses (integration)", () => {
  const RETENTION_MS = 90 * time.ONE_DAY;
  const CLEANUP_BATCH = 500;

  it("are deleted after 90 days, in as many batches as it takes, while one a person agreed to stays", async () => {
    const person = await assistant.signUp(TEST_EMAIL_DOMAIN);
    const { client_id: agreed } = await assistant.registered();
    await assistant.tokensFor(person, { clientId: agreed });
    const now = new Date();
    const old = new Date(now.getTime() - RETENTION_MS - 1);
    const young = new Date(now.getTime() - RETENTION_MS);
    await prisma.oauthClient.update({ where: { clientId: agreed }, data: { updatedAt: old } });
    await prisma.$executeRaw(Prisma.sql`
      WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < ${CLEANUP_BATCH})
      INSERT INTO "oauth_client" ("id", "clientId", "redirectUris", "createdAt", "updatedAt")
      SELECT 'old-' || i, 'old-' || i, '[]', ${old}, ${old} FROM n
    `);
    await prisma.oauthClient.create({
      data: { id: "young", clientId: "young", redirectUris: "[]", updatedAt: young },
    });

    await deleteUnusedOauthClients(now);

    const left = await prisma.oauthClient.findMany({ select: { clientId: true } });
    expect(left.map(({ clientId }) => clientId).toSorted()).toEqual([agreed, "young"].toSorted());
  });
});

describe("an assistant with a metadata document (integration)", () => {
  it("reaches sign-in, also when two requests start at the same moment", async () => {
    const { url, body } = metadataDocument();
    answerFetch(url, () => Response.json(body));

    const responses = await Promise.all([authorizeWithDocument(url), authorizeWithDocument(url)]);

    for (const res of responses) {
      expect(res.status).toBe(httpStatus.FOUND);
      expect(res.headers.get("location")?.startsWith(`${env.APP_URL}${routes.oauthSignIn}?`)).toBe(
        true,
      );
    }

    expect(await storedClients(url)).toBe(1);
  });

  it("is refused when its address resolves to a private network, without a request", async () => {
    const { url, body } = metadataDocument();
    const requests = answerFetch(url, () => Response.json(body));
    mockLookup.mockResolvedValue([{ address: "10.0.0.7", family: 4 }]);

    const res = await authorizeWithDocument(url);

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(await errorOf(res)).toBe("invalid_client");
    expect(requests).toEqual([]);
    expect(await storedClients(url)).toBe(0);
  });

  it("is refused when it names a private address itself", async () => {
    const url = "https://169.254.169.254/oauth/client.json";
    const res = await authorizeWithDocument(url);

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(await storedClients(url)).toBe(0);
  });

  it.each<[string, (document: MetadataDocument) => Response]>([
    [
      "redirects",
      () => new Response(null, { status: httpStatus.FOUND, headers: { location: "/other.json" } }),
    ],
    [
      "is over 5 KB",
      ({ body }) => Response.json({ ...body, client_uri_note: "x".repeat(METADATA_LIMIT_BYTES) }),
    ],
    [
      "is not JSON",
      () => new Response("<html></html>", { headers: { "content-type": "text/html" } }),
    ],
    [
      "names another client_id",
      ({ body }) => Response.json({ ...body, client_id: `${ASSISTANT_ORIGIN}/oauth/other.json` }),
    ],
  ])("is refused when it %s", async (_reason, answer) => {
    const document = metadataDocument();
    const requests = answerFetch(document.url, () => answer(document));

    const res = await authorizeWithDocument(document.url);

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(await errorOf(res)).toBe("invalid_client");
    expect(requests).toHaveLength(1);
    expect(await storedClients(document.url)).toBe(0);
  });
});

describe("the provider's management routes (integration)", () => {
  const redirects = { redirect_uris: ["https://elsewhere.example/callback"] };

  async function refusedStatus(
    method: string,
    path: string,
    body: Record<string, unknown> | undefined,
    clientId: string,
  ): Promise<number> {
    const person = await assistant.signUp(TEST_EMAIL_DOMAIN);
    const stored = async () =>
      Promise.all([prisma.oauthClient.findMany(), prisma.oauthResource.findMany()]);
    const before = await stored();

    const res = await app.request(`/api/auth${path}`, {
      method,
      headers: { cookie: person.cookie, origin: webOrigin, "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify({ client_id: clientId, ...body }) }),
    });

    expect(await stored()).toEqual(before);
    return res.status;
  }

  it.each<[string, string, Record<string, unknown> | undefined]>([
    ["POST", "/oauth2/create-client", redirects],
    ["POST", "/oauth2/register", redirects],
    ["POST", "/oauth2/update-client", { update: redirects }],
    ["POST", "/oauth2/client/rotate-secret", {}],
    ["POST", "/oauth2/delete-client", {}],
    ["GET", "/oauth2/get-client", undefined],
    ["GET", "/oauth2/get-clients", undefined],
  ])("refuses a signed-in person's %s %s and changes nothing", async (method, path, body) => {
    const { client_id: clientId } = await assistant.registered();
    const target = path === "/oauth2/get-client" ? `${path}?client_id=${clientId}` : path;

    expect(await refusedStatus(method, target, body, clientId)).toBe(httpStatus.UNAUTHORIZED);
  });

  it.each<[string, string, Record<string, unknown> | undefined]>([
    ["POST", "/admin/oauth2/create-client", redirects],
    ["PATCH", "/admin/oauth2/update-client", { update: redirects }],
    ["GET", "/admin/oauth2/resources", undefined],
    ["POST", "/admin/oauth2/resources", { identifier: "https://elsewhere.example/mcp" }],
  ])("does not serve %s %s at all", async (method, path, body) => {
    const { client_id: clientId } = await assistant.registered();

    expect(await refusedStatus(method, path, body, clientId)).toBe(httpStatus.NOT_FOUND);
  });
});

describe("cross-origin access to sign-in (integration)", () => {
  const anywhere = "https://inspector.example";

  async function preflight(path: string): Promise<Response> {
    return app.request(path, {
      method: "OPTIONS",
      headers: {
        origin: anywhere,
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization,content-type,mcp-protocol-version",
      },
    });
  }

  it.each([
    "/api/auth/oauth2/token",
    "/api/auth/oauth2/register",
    "/api/auth/oauth2/revoke",
    "/api/auth/oauth2/userinfo",
    "/api/auth/jwks",
    "/api/auth/.well-known/openid-configuration",
    RESOURCE_METADATA_PATH,
    "/mcp",
  ])("lets a page on any website call %s without cookies", async (path) => {
    const asked = await preflight(path);
    const answered = await app.request(path, { headers: { origin: anywhere } });

    for (const res of [asked, answered]) {
      expect(res.headers.get("access-control-allow-origin")).toBe("*");
      expect(res.headers.has("access-control-allow-credentials")).toBe(false);
    }

    expect(asked.headers.get("access-control-allow-headers")?.toLowerCase().split(",")).toEqual(
      expect.arrayContaining(["authorization", "content-type", "mcp-protocol-version"]),
    );
    expect(answered.headers.get("access-control-expose-headers")?.split(",")).toEqual(
      expect.arrayContaining(["WWW-Authenticate", "X-Request-Id"]),
    );
  });

  it.each([
    "/api/organizations",
    "/api/auth/get-session",
    "/api/auth/oauth2/authorize",
    "/api/auth/oauth2/consent",
    "/api/auth/oauth2/public-client",
  ])("still answers only the web app's origin on %s", async (path) => {
    const foreign = await preflight(path);
    const own = await app.request(path, { headers: { origin: webOrigin } });

    expect(foreign.headers.has("access-control-allow-origin")).toBe(false);
    expect(own.headers.get("access-control-allow-origin")).toBe(webOrigin);
    expect(own.headers.get("access-control-allow-credentials")).toBe("true");
  });
});

describe("secrets of the OAuth server (integration)", () => {
  it("never logs a code, a verifier or a token", async () => {
    const person = await assistant.signUp(TEST_EMAIL_DOMAIN);
    const { client_id: clientId } = await assistant.registered();
    const verifier = newVerifier();
    const secrets = [verifier];

    const lines = await captureConsoleLines(async () => {
      const code = await assistant.code(person, clientId, verifier);
      const tokens = TokensSchema.parse(
        await (await assistant.trade(clientId, code, verifier)).json(),
      );
      secrets.push(code, tokens.access_token, tokens.refresh_token);

      await assistant.trade(clientId, code, verifier);
      await assistant.refresh(clientId, tokens.refresh_token);
      await assistant.refresh(clientId, `${tokens.refresh_token}x`);
      await app.request("/api/auth/oauth2/userinfo", {
        headers: { authorization: `Bearer ${tokens.access_token}` },
      });
    });

    expect(lines.length).toBeGreaterThan(0);
    expect(secrets).toHaveLength(4);
    expect(secrets.filter((secret) => lines.some((line) => line.includes(secret)))).toEqual([]);
  });

  it("stores its signing key encrypted", async () => {
    await app.request("/api/auth/jwks");
    const [key] = await prisma.jwks.findMany();

    expect(key?.publicKey).toContain('"kty"');
    expect(key?.privateKey).not.toContain('"kty"');
  });

  it("mints no token for a website session", async () => {
    const { cookie } = await assistant.signUp(TEST_EMAIL_DOMAIN);
    const session = await app.request("/api/auth/get-session", { headers: { cookie } });
    const token = await app.request("/api/auth/token", { headers: { cookie } });

    expect(session.status).toBe(httpStatus.OK);
    expect(session.headers.has("set-auth-jwt")).toBe(false);
    expect(token.status).toBe(httpStatus.NOT_FOUND);
  });
});
