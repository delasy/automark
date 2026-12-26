import { httpRequest } from "../constants/http-request.constant.js";
import { oauthServer } from "../constants/oauth-server.constant.js";
import { env } from "../env.js";
import { factory } from "../lib/factory.js";

const MCP_HOSTNAME = new URL(env.MCP_BASE_URL).hostname;
const HAS_MCP_HOST = MCP_HOSTNAME !== new URL(env.BASE_URL).hostname;
const MCP_HOST_PATHS: ReadonlySet<string> = new Set(oauthServer.MCP_HOST_PATHS);

export const separateMcpHost = factory.createMiddleware(async (c, next) => {
  const { path, url } = c.req;

  if (HAS_MCP_HOST && path !== httpRequest.ROBOTS_PATH) {
    const isMcpHost = new URL(url).hostname === MCP_HOSTNAME;

    if (isMcpHost !== MCP_HOST_PATHS.has(path)) {
      return c.notFound();
    }
  }

  return next();
});
