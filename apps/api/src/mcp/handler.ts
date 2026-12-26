import { productVersion } from "@huglead/shared/changelog";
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
import type { McpCaller } from "./setup/setup-call.js";

const SERVER_INFO = { name: "huglead", title: "Huglead", version: productVersion };
const MCP_HOSTNAME = new URL(env.MCP_BASE_URL).hostname;

const BATCH_REFUSAL = {
  jsonrpc: "2.0",
  error: { code: -32600, message: "Send one message per request, not an array of messages." },
  id: null,
};

function listedInput(input: z.ZodObject): StandardSchemaWithJSON {
  const { jsonSchema, vendor, version } = input["~standard"];

  return { "~standard": { jsonSchema, vendor, version, validate: (value = {}) => ({ value }) } };
}

async function createServer(caller: McpCaller): Promise<McpServer> {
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
      async (args) => callTool(tool, caller, args),
    );
  }

  return server;
}

export async function answerMcpRequest(request: Request, caller: McpCaller): Promise<Response> {
  const parsedBody = request.method === "POST" ? await readJsonBodyOrNull(request) : undefined;

  if (Array.isArray(parsedBody)) {
    return Response.json(BATCH_REFUSAL, { status: httpStatus.BAD_REQUEST });
  }

  const problems: Error[] = [];
  const handler = createMcpHandler(async () => createServer(caller), {
    allowedHostnames: [MCP_HOSTNAME],
    allowedOriginHostnames: "*",
    corsOptions: false,
    legacy: "stateless",
    onerror: (error) => problems.push(error),
    route: oauthServer.MCP_PATH,
  });
  const response = await handler.fetch(request, { parsedBody });

  if (response.status >= httpStatus.INTERNAL_SERVER_ERROR) {
    reportError(problems.at(-1), { extra: { op: "mcp" } });
  }

  return response;
}
