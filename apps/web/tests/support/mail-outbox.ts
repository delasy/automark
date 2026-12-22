import { httpStatus } from "@automark/shared/constants";
import {
  E2eEmailListResponseSchema,
  type E2eEmail,
  type E2eEmailKind,
} from "@automark/shared/dtos";
import type { APIRequestContext } from "@playwright/test";
import { expect } from "../fixtures";

const E2E_EMAILS_PATH = "/api/e2e/emails";

export async function emailsSentTo(apiRequest: APIRequestContext, to: string): Promise<E2eEmail[]> {
  const res = await apiRequest.get(E2E_EMAILS_PATH, { params: { to } });

  expect(res.status(), `listing the emails sent to ${to} failed: ${await res.text()}`).toBe(
    httpStatus.OK,
  );

  return E2eEmailListResponseSchema.parse(await res.json()).data;
}

async function latestLink(
  apiRequest: APIRequestContext,
  to: string,
  kind: E2eEmailKind,
): Promise<string | null> {
  const latest = (await emailsSentTo(apiRequest, to)).find((email) => email.kind === kind);

  return latest?.url ?? null;
}

export async function latestEmailLink(
  apiRequest: APIRequestContext,
  to: string,
  kind: E2eEmailKind,
): Promise<string> {
  const missing = `no ${kind} email with a link was sent to ${to}`;

  await expect.poll(() => latestLink(apiRequest, to, kind), { message: missing }).not.toBeNull();

  const url = await latestLink(apiRequest, to, kind);

  if (url === null) {
    throw new Error(missing);
  }

  return url;
}
