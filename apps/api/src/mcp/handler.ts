import { httpStatus } from "@huglead/shared/constants";
import { readJsonBodyOrNull } from "@huglead/shared/utils";
import { McpServer, type StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import type * as z from "zod";
import { oauthServer } from "../constants/oauth-server.constant.js";
import { loadTools } from "../engine/tools/registry.js";
import { env } from "../env.js";
import { reportError } from "../lib/error-reporting.js";
import { callTool } from "./call-tool.js";
import { MCP_INSTRUCTIONS } from "./instructions.js";

const SERVER_INFO = { name: "huglead", title: "Huglead", version: "1.0.0" };
const API_HOSTNAME = new URL(env.BASE_URL).hostname;

const BATCH_REFUSAL = {
  jsonrpc: "2.0",
  error: { code: -32600, message: "Send one message per request, not an array of messages." },
  id: null,
};

// The SDK lists the tool's schema but leaves parsing to `tool.call`: parsing twice would break an
// input that transforms, and would answer an unpaid account's wrong input before the checkout link.
function listedInput(input: z.ZodObject): StandardSchemaWithJSON {
  const { jsonSchema, vendor, version } = input["~standard"];

  return { "~standard": { jsonSchema, vendor, version, validate: (value) => ({ value }) } };
}

async function createServer(userId: string): Promise<McpServer> {
  const server = new McpServer(SERVER_INFO, {
    capabilities: { tools: { listChanged: false } },
    instructions: MCP_INSTRUCTIONS,
  });

  for (const tool of await loadTools()) {
    const { description, hints, input, name, title } = tool;

    server.registerTool(
      name,
      {
        title,
        description,
        inputSchema: listedInput(input),
        annotations: { readOnlyHint: hints.readOnly, destructiveHint: hints.destructive },
      },
      async (args) => callTool(tool, userId, args),
    );
  }

  return server;
}

export async function answerMcpRequest(request: Request, userId: string): Promise<Response> {
  const parsedBody = request.method === "POST" ? await readJsonBodyOrNull(request) : undefined;

  // The limit counts requests, and the SDK would run up to 100 calls from one array.
  if (Array.isArray(parsedBody)) {
    return Response.json(BATCH_REFUSAL, { status: httpStatus.BAD_REQUEST });
  }

  const problems: Error[] = [];
  const handler = createMcpHandler(async () => createServer(userId), {
    allowedHostnames: [API_HOSTNAME],
    allowedOriginHostnames: "*",
    corsOptions: false,
    legacy: "stateless",
    onerror: (error) => problems.push(error),
    route: oauthServer.MCP_PATH,
  });
  // The SDK gets the body we checked and never parses it itself, so the two cannot disagree.
  const response = await handler.fetch(request, { parsedBody });

  // The SDK tells us about every malformed request too; only a 5xx is our own failure.
  if (response.status >= httpStatus.INTERNAL_SERVER_ERROR) {
    reportError(problems.at(-1), { extra: { op: "mcp" } });
  }

  return response;
}
