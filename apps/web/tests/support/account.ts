import { e2e } from "@huglead/shared/constants";
import type { APIRequestContext } from "@playwright/test";
import { apiBaseUrl, expect, webOrigin } from "../fixtures";
import { e2eCdnUrl } from "../web-servers";

export const UPDATE_USER_PATH = "/api/auth/update-user";

export const hostedAvatarUrl = `${e2eCdnUrl}/avatars/e2e/profile-picture.png`;

export const cdnAvatarsPrefix = `${e2eCdnUrl}/avatars/`;

const FIXTURE_HEADERS = {
  [e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER]: e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE,
};

export async function linkGoogleAccountViaApi(apiRequest: APIRequestContext): Promise<void> {
  const res = await apiRequest.put("/api/e2e/users/me/google-account", {
    headers: FIXTURE_HEADERS,
  });
  expect(res.ok(), `linking a Google account failed: ${await res.text()}`).toBe(true);
}

export async function dropPasswordViaApi(apiRequest: APIRequestContext): Promise<void> {
  const res = await apiRequest.delete("/api/e2e/users/me/password", {
    headers: FIXTURE_HEADERS,
  });
  expect(res.ok(), `dropping the password failed: ${await res.text()}`).toBe(true);
}

export async function setDisplayName(apiRequest: APIRequestContext, name: string): Promise<void> {
  const res = await apiRequest.post(UPDATE_USER_PATH, { data: { name } });
  expect(res.ok(), `renaming the user failed: ${await res.text()}`).toBe(true);
}

export async function setAvatarImage(request: APIRequestContext, image: string): Promise<void> {
  const res = await request.post(`${apiBaseUrl}${UPDATE_USER_PATH}`, {
    data: { image },
    headers: { Origin: webOrigin },
  });
  expect(res.ok(), `setting the avatar failed: ${await res.text()}`).toBe(true);
}

export async function clearAvatar(apiRequest: APIRequestContext): Promise<void> {
  const res = await apiRequest.delete("/api/users/avatar");
  expect(res.ok(), `removing the avatar failed: ${await res.text()}`).toBe(true);
}
