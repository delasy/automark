import { e2e } from "@huglead/shared/constants";
import type { APIRequestContext, Page } from "@playwright/test";
import { expect } from "../fixtures";

const LEADS_PATH = /^\/[^/]+$/u;

export async function expectLeadsPage(page: Page): Promise<void> {
  await expect(page.getByRole("heading", { level: 1, name: "Leads", exact: true })).toBeVisible();
  await expect(page, "Leads should be the first page of the organization").toHaveURL((url) =>
    LEADS_PATH.test(url.pathname),
  );
}

export async function seedLeadsViaApi(
  ownerRequest: APIRequestContext,
  organizationId: string,
): Promise<void> {
  const res = await ownerRequest.put(`/api/e2e/organizations/${organizationId}/leads`, {
    headers: { [e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER]: e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE },
  });

  expect(res.ok(), `seeding the leads failed: ${await res.text()}`).toBe(true);
}
