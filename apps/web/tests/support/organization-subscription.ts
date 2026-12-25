import { e2e, httpStatus, type ErrorCode } from "@huglead/shared/constants";
import type { SeedOrganizationSubscriptionE2eBody } from "@huglead/shared/validators";
import type { APIRequestContext, Page, Request } from "@playwright/test";
import { ACTIVATION_POLL_TIMEOUT_MS } from "../../src/hooks/useOrganizationPlanActivationPending";
import { organizationPlanActivationPendingKey } from "../../src/lib/storage-keys";
import { expect } from "../fixtures";

const FIXTURE_HEADERS = {
  [e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER]: e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE,
};

export async function lapseOrganizationViaApi(
  ownerRequest: APIRequestContext,
  organizationId: string,
): Promise<void> {
  const res = await ownerRequest.put(`/api/e2e/organizations/${organizationId}/lapsed`, {
    headers: FIXTURE_HEADERS,
  });

  expect(res.ok(), `lapsing the organization failed: ${await res.text()}`).toBe(true);
}

export async function seedOrganizationSubscriptionViaApi(
  ownerRequest: APIRequestContext,
  organizationId: string,
  subscription: SeedOrganizationSubscriptionE2eBody,
): Promise<void> {
  const res = await ownerRequest.put(`/api/e2e/organizations/${organizationId}/subscription`, {
    data: subscription,
    headers: FIXTURE_HEADERS,
  });

  expect(
    res.ok(),
    `seeding a ${subscription.status} subscription failed: ${await res.text()}`,
  ).toBe(true);
}

export async function seedPlanActivationPending(
  page: Page,
  organizationId: string,
  completedAt: number = Date.now(),
): Promise<void> {
  await page.addInitScript(
    ({ key, pollUntil }) => window.localStorage.setItem(key, String(pollUntil)),
    {
      key: organizationPlanActivationPendingKey(organizationId),
      pollUntil: completedAt + ACTIVATION_POLL_TIMEOUT_MS,
    },
  );
}

export async function refuseCheckout(
  page: Page,
  organizationId: string,
  message: ErrorCode,
): Promise<void> {
  await page.route(`**/api/organizations/${organizationId}/subscription/checkout`, (route) =>
    route.fulfill({
      status: httpStatus.CONFLICT,
      contentType: "application/json",
      body: JSON.stringify({ success: false, message }),
    }),
  );
}

export function isPlanRead(request: Request, organizationId: string): boolean {
  return (
    request.method() === "GET" &&
    new URL(request.url()).pathname === `/api/organizations/${organizationId}/subscription`
  );
}

export function waitForPlanRead(page: Page, organizationId: string): Promise<Request> {
  return page.waitForRequest((request) => isPlanRead(request, organizationId));
}
