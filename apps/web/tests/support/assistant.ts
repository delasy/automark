import {
  Client,
  StreamableHTTPClientTransport,
  UnauthorizedError,
  type OAuthClientProvider,
  type OAuthDiscoveryState,
  type StoredOAuthClientInformation,
  type StoredOAuthTokens,
} from "@modelcontextprotocol/client";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import * as z from "zod";
import { apiBaseUrl, expect } from "../fixtures";

const LOOPBACK_HOST = "127.0.0.1";
const RETURN_PATH = "/callback";
const MCP_ADDRESS = `${apiBaseUrl}/mcp`;

const AddressSchema = z.object({ port: z.number() });
const TextAnswerSchema = z.object({ content: z.tuple([z.object({ text: z.string() })]) });
const JsonObjectSchema = z.record(z.string(), z.unknown());

export type AssistantProtocol = "auto" | "legacy";

export interface Assistant {
  answerFrom: (client: Client, tool: string) => Promise<Record<string, unknown>>;
  close: () => Promise<void>;
  finishSignIn: (returned: URLSearchParams) => Promise<void>;
  open: (protocol: AssistantProtocol) => Promise<Client>;
  requestUrl: (extra?: Readonly<Record<string, string>>) => string;
  returnUrl: string;
  state: string;
}

interface SignInMemory {
  client?: StoredOAuthClientInformation;
  discovery?: OAuthDiscoveryState;
  request?: URL;
  tokens?: StoredOAuthTokens;
  verifier: string;
}

function rememberingProvider(
  memory: SignInMemory,
  name: string,
  returnUrl: string,
  state: string,
): OAuthClientProvider {
  return {
    clientInformation: () => memory.client,
    clientMetadata: {
      client_name: name,
      redirect_uris: [returnUrl],
      token_endpoint_auth_method: "none",
    },
    codeVerifier: () => memory.verifier,
    discoveryState: () => memory.discovery,
    redirectToAuthorization: (url) => {
      memory.request = url;
    },
    redirectUrl: returnUrl,
    saveClientInformation: (client) => {
      memory.client = client;
    },
    saveCodeVerifier: (verifier) => {
      memory.verifier = verifier;
    },
    saveDiscoveryState: (discovery) => {
      memory.discovery = discovery;
    },
    saveTokens: (tokens) => {
      memory.tokens = tokens;
    },
    state: () => state,
    tokens: () => memory.tokens,
  };
}

export async function startAssistant(name: string): Promise<Assistant> {
  const server = createServer((_req, res) => {
    res.end("Back at the assistant");
  });
  server.listen(0, LOOPBACK_HOST);
  await once(server, "listening");

  const { port } = AddressSchema.parse(server.address());
  const returnUrl = `http://${LOOPBACK_HOST}:${port}${RETURN_PATH}`;
  const state = randomBytes(8).toString("base64url");
  const memory: SignInMemory = { verifier: "" };
  const authProvider = rememberingProvider(memory, name, returnUrl, state);
  const newTransport = () =>
    new StreamableHTTPClientTransport(new URL(MCP_ADDRESS), { authProvider });
  const newClient = (protocol: AssistantProtocol) =>
    new Client({ name, version: "1.0.0" }, { versionNegotiation: { mode: protocol } });

  const signInTransport = newTransport();
  await expect(
    newClient("auto").connect(signInTransport),
    "the address alone should send the assistant to sign in",
  ).rejects.toThrow(UnauthorizedError);
  const request = z.instanceof(URL).parse(memory.request);

  return {
    answerFrom: async (client, tool) => {
      const { content } = TextAnswerSchema.parse(await client.callTool({ name: tool }));
      return JsonObjectSchema.parse(JSON.parse(content[0].text));
    },
    close: async () => {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    },
    finishSignIn: (returned) => signInTransport.finishAuth(returned),
    open: async (protocol) => {
      const client = newClient(protocol);
      await client.connect(newTransport());
      return client;
    },
    requestUrl: (extra = {}) => {
      const url = new URL(request);

      for (const [key, value] of Object.entries(extra)) {
        url.searchParams.set(key, value);
      }

      return url.href;
    },
    returnUrl,
    state,
  };
}
