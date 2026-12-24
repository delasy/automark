export const oauthServer = {
  ISSUER_PATH: "/api/auth",
  MCP_PATH: "/mcp",
  RESOURCE_METADATA_PATH: "/.well-known/oauth-protected-resource/mcp",
  REGISTER_PATH: "/api/auth/oauth2/register",
  MACHINE_PATHS: [
    "/.well-known/*",
    "/api/auth/.well-known/*",
    "/api/auth/jwks",
    "/api/auth/oauth2/token",
    "/api/auth/oauth2/revoke",
    "/api/auth/oauth2/userinfo",
  ],
} as const;
