import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import * as z from "zod";
import type { RequestTarget } from "./session-client.js";

export type Protocol = "2025" | "2026-07-28";

const TextAnswerSchema = z.object({
  content: z.tuple([z.object({ type: z.literal("text"), text: z.string() })]),
  isError: z.boolean().optional(),
});

export const JsonObjectSchema = z.record(z.string(), z.unknown());

export interface McpTestClientOptions {
  app: RequestTarget;
  address: string;
}

export interface ToolReply {
  isError: boolean;
  text: string;
}

export interface McpSession {
  client: Client;
  reply: (tool: string, args?: Record<string, unknown>) => Promise<ToolReply>;
  answer: (tool: string, args?: Record<string, unknown>) => Promise<Record<string, unknown>>;
}

export function mcpTestClient({ app, address }: McpTestClientOptions) {
  const { host } = new URL(address);

  function withHost(headers: RequestInit["headers"]): Headers {
    const all = new Headers(headers);
    all.set("host", host);

    return all;
  }

  async function post(headers: Record<string, string>, body: string): Promise<Response> {
    return app.request(address, {
      method: "POST",
      headers: withHost({
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
        ...headers,
      }),
      body,
    });
  }

  async function listTools(headers: Record<string, string>): Promise<Response> {
    return post(headers, JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }));
  }

  async function connect(token: string, protocol: Protocol = "2026-07-28"): Promise<McpSession> {
    const client = new Client(
      { name: "test-assistant", version: "1.0.0" },
      {
        versionNegotiation: {
          mode: protocol === "2025" ? "legacy" : { pin: protocol },
        },
      },
    );

    await client.connect(
      new StreamableHTTPClientTransport(new URL(address), {
        authProvider: { token: async () => token },
        fetch: async (url, init) =>
          app.request(String(url), { ...init, headers: withHost(init?.headers) }),
      }),
    );

    const reply: McpSession["reply"] = async (tool, args = {}) => {
      const { content, isError = false } = TextAnswerSchema.parse(
        await client.callTool({ name: tool, arguments: args }),
      );

      return { isError, text: content[0].text };
    };

    return {
      client,
      reply,
      answer: async (tool, args) =>
        JsonObjectSchema.parse(JSON.parse((await reply(tool, args)).text)),
    };
  }

  return { connect, listTools, post };
}
