import { httpStatus, time } from "@huglead/shared/constants";
import {
  Client,
  StreamableHTTPClientTransport,
  UnauthorizedError,
  type OAuthClientProvider,
  type StoredOAuthClientInformation,
  type StoredOAuthTokens,
} from "@modelcontextprotocol/client";
import fc from "fast-check";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { JsonObjectSchema, mcpTestClient } from "../helpers/mcp-client.js";
import {
  accessClaims,
  LOOPBACK_REDIRECT,
  newVerifier,
  oauthTestClient,
  type Person,
} from "../helpers/oauth-client.js";

const MCP_ORIGIN = vi.hoisted(() => {
  const origin = "https://mcp.huglead.test";
  process.env.MCP_BASE_URL = origin;

  return origin;
});

const mockCallTool = vi.hoisted(() => vi.fn());

vi.mock("../../src/mcp/call-tool.js", async (importOriginal) => {
  const { callTool } = await importOriginal<typeof import("../../src/mcp/call-tool.js")>();
  mockCallTool.mockImplementation(callTool);

  return { callTool: mockCallTool };
});

const { app } = await import("../../src/app.js");
const { auth } = await import("../../src/lib/auth.js");
const { prisma } = await import("@huglead/db");
const { env } = await import("../../src/env.js");

const TEST_EMAIL_DOMAIN = "@mcp-host.test";
const MCP_ADDRESS = `${MCP_ORIGIN}/mcp`;
const FORMER_ADDRESS = `${env.BASE_URL}/mcp`;
const ISSUER = `${env.BASE_URL}/api/auth`;
const METADATA_PATH = "/.well-known/oauth-protected-resource/mcp";
const METADATA_PATHS = ["/.well-known/oauth-protected-resource", METADATA_PATH];
const METADATA_CHALLENGE = `resource_metadata="${MCP_ORIGIN}${METADATA_PATH}"`;
const MCP_HOST_PATHS = ["/mcp", ...METADATA_PATHS, "/robots.txt"];
const METHODS = ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"];
const GET_STARTED = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "tools/call",
  params: { name: "get_started", arguments: {} },
});

const TextAnswerSchema = z.object({ content: z.tuple([z.object({ text: z.string() })]) });

const [webOrigin = env.APP_URL] = env.CORS_ORIGIN;
const assistant = oauthTestClient({
  app,
  apiOrigin: env.BASE_URL,
  webOrigin,
  resource: MCP_ADDRESS,
});
const mcp = mcpTestClient({ app, address: MCP_ADDRESS });

function bearer(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

interface Agreement {
  clientId: string;
  person: Person;
}

async function agreedPerson(): Promise<Agreement> {
  const person = await assistant.signUp(TEST_EMAIL_DOMAIN);
  const { client_id: clientId } = await assistant.registered();
  await assistant.code(person, clientId, newVerifier());

  return { clientId, person };
}

async function signedToken(claims: Record<string, unknown>): Promise<string> {
  const iat = Math.floor(Date.now() / time.ONE_SECOND);
  const { token } = await auth.api.signJWT({ body: { payload: { iss: ISSUER, iat, ...claims } } });

  return token;
}

async function requestTo(address: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("host", new URL(address).host);

  return app.request(address, { ...init, headers });
}

interface SignInMemory {
  client?: StoredOAuthClientInformation;
  request?: URL;
  tokens?: StoredOAuthTokens;
  verifier: string;
}

function rememberingProvider(memory: SignInMemory): OAuthClientProvider {
  return {
    clientInformation: () => memory.client,
    clientMetadata: {
      client_name: "Address-only Assistant",
      redirect_uris: [LOOPBACK_REDIRECT],
      token_endpoint_auth_method: "none",
    },
    codeVerifier: () => memory.verifier,
    redirectToAuthorization: (url) => {
      memory.request = url;
    },
    redirectUrl: LOOPBACK_REDIRECT,
    saveClientInformation: (client) => {
      memory.client = client;
    },
    saveCodeVerifier: (verifier) => {
      memory.verifier = verifier;
    },
    saveTokens: (tokens) => {
      memory.tokens = tokens;
    },
    tokens: () => memory.tokens,
  };
}

beforeEach(() => {
  mockCallTool.mockClear();
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { email: { endsWith: TEST_EMAIL_DOMAIN } } });
  await prisma.oauthClient.deleteMany({});
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("an assistant given only the MCP host's address (integration)", () => {
  it("registers, signs in with the issuer on the api host, lists the tools and gets an answer", async () => {
    const person = await assistant.signUp(TEST_EMAIL_DOMAIN);
    const memory: SignInMemory = { verifier: "" };
    const newTransport = () =>
      new StreamableHTTPClientTransport(new URL(MCP_ADDRESS), {
        authProvider: rememberingProvider(memory),
        fetch: async (url, init) => requestTo(String(url), init),
      });
    const newClient = () => new Client({ name: "address-only", version: "1.0.0" });
    const signIn = newTransport();

    await expect(newClient().connect(signIn)).rejects.toThrow(UnauthorizedError);

    const request = z.instanceof(URL).parse(memory.request);
    expect(`${request.origin}${request.pathname}`).toBe(`${ISSUER}/oauth2/authorize`);

    const asked = await requestTo(request.href, { headers: { cookie: person.cookie } });
    const back = await assistant.agree(person.cookie, asked.headers.get("location") ?? "");
    await signIn.finishAuth(back.searchParams);

    const claims = accessClaims(memory.tokens?.access_token ?? "");
    expect(claims).toMatchObject({ iss: ISSUER, sub: person.id });
    expect(claims.aud).toContain(MCP_ADDRESS);
    expect(claims.aud).not.toContain(FORMER_ADDRESS);

    const client = newClient();
    await client.connect(newTransport());
    const { tools } = await client.listTools();
    const { content } = TextAnswerSchema.parse(await client.callTool({ name: "get_started" }));

    expect(tools.map(({ name }) => name)).toContain("get_started");
    expect(JsonObjectSchema.parse(JSON.parse(content[0].text))).toMatchObject({
      plan: "none",
      status: "no_product",
      setup_page: `${env.APP_URL}/onboarding`,
    });
  });
});

describe("the MCP host (integration)", () => {
  it("sends a caller without a token, or whose person is gone, to its own metadata", async () => {
    const { clientId } = await agreedPerson();
    const gone = await signedToken({ aud: MCP_ADDRESS, azp: clientId, sub: randomUUID() });
    const [unsigned, orphaned] = [await mcp.listTools({}), await mcp.listTools(bearer(gone))];

    expect(unsigned.status).toBe(httpStatus.UNAUTHORIZED);
    expect(unsigned.headers.get("www-authenticate")).toBe(`Bearer ${METADATA_CHALLENGE}`);
    expect(orphaned.status).toBe(httpStatus.UNAUTHORIZED);
    expect(orphaned.headers.get("www-authenticate")).toBe(
      `Bearer error="invalid_token", ${METADATA_CHALLENGE}`,
    );
  });

  it.each(METADATA_PATHS)("names itself and the issuer on the api host at %s", async (path) => {
    const res = await requestTo(`${MCP_ORIGIN}${path}`);

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toMatchObject({
      resource: MCP_ADDRESS,
      authorization_servers: [ISSUER],
    });
  });

  it("refuses a token issued for the api host's address, and runs no tool", async () => {
    const { clientId, person } = await agreedPerson();
    const claims = { azp: clientId, sub: person.id };
    const former = await signedToken({ ...claims, aud: FORMER_ADDRESS });
    const current = await signedToken({ ...claims, aud: MCP_ADDRESS });

    const refused = await mcp.post(bearer(former), GET_STARTED);

    expect(refused.status).toBe(httpStatus.UNAUTHORIZED);
    expect(refused.headers.get("www-authenticate")).toContain(METADATA_CHALLENGE);
    expect(mockCallTool).not.toHaveBeenCalled();

    const answered = await mcp.post(bearer(current), GET_STARTED);
    await answered.text();

    expect(answered.status).toBe(httpStatus.OK);
    expect(mockCallTool).toHaveBeenCalledOnce();
  });

  it("keeps crawlers out", async () => {
    const res = await requestTo(`${MCP_ORIGIN}/robots.txt`);

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.text()).toContain("Disallow: /");
  });

  it("answers 404 on every other path, whatever the method, cookie or token", async () => {
    const { clientId, person } = await agreedPerson();
    const token = await signedToken({ aud: MCP_ADDRESS, azp: clientId, sub: person.id });
    const path = fc
      .oneof(
        fc.constantFrom(...new Set(app.routes.map((route) => route.path))),
        fc.constantFrom(
          "/",
          "/mcp/",
          "/api/auth/get-session",
          "/api/auth/oauth2/token",
          "/api/auth/.well-known/openid-configuration",
          "/.well-known/oauth-authorization-server/api/auth",
          "/.well-known/oauth-protected-resource/",
        ),
        fc.webPath(),
      )
      .filter((candidate) => !MCP_HOST_PATHS.includes(candidate));
    const headers = fc.constantFrom<Record<string, string>>(
      {},
      { cookie: person.cookie },
      bearer(token),
      { ...bearer(token), cookie: person.cookie, origin: webOrigin },
    );

    await fc.assert(
      fc.asyncProperty(path, fc.constantFrom(...METHODS), headers, async (at, method, sent) => {
        const res = await requestTo(`${MCP_ORIGIN}${at}`, { method, headers: sent });

        expect(res.status).toBe(httpStatus.NOT_FOUND);
      }),
      { numRuns: 500 },
    );
  });
});

describe("the api host beside an MCP host (integration)", () => {
  it.each(["/mcp", ...METADATA_PATHS])("answers 404 at %s", async (path) => {
    const { clientId, person } = await agreedPerson();
    const token = await signedToken({ aud: MCP_ADDRESS, azp: clientId, sub: person.id });

    for (const method of ["GET", "OPTIONS", "POST"]) {
      const res = await requestTo(`${env.BASE_URL}${path}`, { method, headers: bearer(token) });

      expect(res.status).toBe(httpStatus.NOT_FOUND);
    }
  });

  it("still answers its health check, website sessions and the issuer's metadata", async () => {
    const { cookie, id } = await assistant.signUp(TEST_EMAIL_DOMAIN);
    const [ready, session, issuer] = await Promise.all([
      requestTo(`${env.BASE_URL}/api/ready`),
      requestTo(`${ISSUER}/get-session`, { headers: { cookie } }),
      requestTo(`${env.BASE_URL}/.well-known/oauth-authorization-server/api/auth`),
    ]);

    expect(ready.status).toBe(httpStatus.OK);
    expect(await session.json()).toMatchObject({ user: { id } });
    expect(await issuer.json()).toMatchObject({ issuer: ISSUER });
  });
});
