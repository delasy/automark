import { createHash, randomBytes } from "node:crypto";

const TOKEN_BYTES = 24;
const MAGIC_LINK_RECORD_TYPE = "magic-link";
export const LOGIN_LINK_TTL_DAYS = 7;

export function generateToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}

export function magicLinkIdentifier(token: string): string {
  return `${MAGIC_LINK_RECORD_TYPE}:${hashToken(token)}`;
}

export function magicLinkValue(email: string, name: string): string {
  return JSON.stringify({ type: MAGIC_LINK_RECORD_TYPE, email, name });
}

export function buildLoginLink(token: string, baseUrl: string, appUrl: string): string {
  const loginLink = new URL("/api/auth/magic-link/verify", baseUrl);
  loginLink.searchParams.set("token", token);
  loginLink.searchParams.set("callbackURL", `${appUrl}/dashboard`);
  return loginLink.href;
}
