import { time } from "@huglead/shared/constants";

export const oauthServer = {
  ISSUER_PATH: "/api/auth",
  MCP_PATH: "/mcp",
  RESOURCE_METADATA_PATH: "/.well-known/oauth-protected-resource/mcp",
  MCP_HOST_PATHS: [
    "/mcp",
    "/.well-known/oauth-protected-resource",
    "/.well-known/oauth-protected-resource/mcp",
  ],
  REGISTER_PATH: "/api/auth/oauth2/register",
  MACHINE_PATHS: [
    "/.well-known/*",
    "/api/auth/.well-known/*",
    "/api/auth/jwks",
    "/api/auth/oauth2/token",
    "/api/auth/oauth2/revoke",
    "/api/auth/oauth2/userinfo",
  ],
  UNUSED_CLIENT_RETENTION_MS: 3 * time.THIRTY_DAYS,
  CLIENT_CLEANUP_BATCH_SIZE: 500,
  CLIENT_CLEANUP_BATCHES_PER_RUN: 50,
} as const;
