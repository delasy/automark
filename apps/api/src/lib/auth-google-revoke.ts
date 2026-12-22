import { httpStatus } from "@automark/shared/constants";

const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const TOKEN_ALREADY_INVALID_STATUS = httpStatus.BAD_REQUEST;

export async function revokeGoogleToken(token: string): Promise<void> {
  const response = await fetch(GOOGLE_REVOKE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token }).toString(),
  });

  if (!response.ok && response.status !== TOKEN_ALREADY_INVALID_STATUS) {
    throw new Error(`Google token revocation failed with status ${response.status}`);
  }
}
