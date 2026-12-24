import { httpStatus } from "@huglead/shared/constants";
import type { APIRequestContext } from "@playwright/test";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import * as z from "zod";
import { apiBaseUrl, expect } from "../fixtures";

const LOOPBACK_HOST = "127.0.0.1";
const RETURN_PATH = "/callback";

const AddressSchema = z.object({ port: z.number() });
const ClientSchema = z.object({ client_id: z.string() });

export interface Assistant {
  close: () => Promise<void>;
  requestUrl: (extra?: Readonly<Record<string, string>>) => string;
  returnUrl: string;
  state: string;
}

export async function startAssistant(request: APIRequestContext, name: string): Promise<Assistant> {
  const server = createServer((_req, res) => {
    res.end("Back at the assistant");
  });
  server.listen(0, LOOPBACK_HOST);
  await once(server, "listening");

  const { port } = AddressSchema.parse(server.address());
  const returnUrl = `http://${LOOPBACK_HOST}:${port}${RETURN_PATH}`;
  const registered = await request.post(`${apiBaseUrl}/api/auth/oauth2/register`, {
    data: { client_name: name, redirect_uris: [returnUrl], token_endpoint_auth_method: "none" },
  });
  expect(registered.status(), `registering failed: ${await registered.text()}`).toBe(
    httpStatus.CREATED,
  );

  const { client_id: clientId } = ClientSchema.parse(await registered.json());
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(8).toString("base64url");

  return {
    close: async () => {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    },
    requestUrl: (extra = {}) => {
      const query = new URLSearchParams({
        client_id: clientId,
        code_challenge: createHash("sha256").update(verifier).digest("base64url"),
        code_challenge_method: "S256",
        redirect_uri: returnUrl,
        resource: `${apiBaseUrl}/mcp`,
        response_type: "code",
        state,
        ...extra,
      });

      return `${apiBaseUrl}/api/auth/oauth2/authorize?${query.toString()}`;
    },
    returnUrl,
    state,
  };
}
