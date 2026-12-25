import { e2e } from "@huglead/shared/constants";
import type { SeedProductE2eBody } from "@huglead/shared/validators";
import type { APIRequestContext } from "@playwright/test";
import { expect } from "../fixtures";

export async function seedProductViaApi(
  ownerRequest: APIRequestContext,
  organizationId: string,
  state: SeedProductE2eBody["state"],
): Promise<void> {
  const res = await ownerRequest.put(`/api/e2e/organizations/${organizationId}/product`, {
    data: { state } satisfies SeedProductE2eBody,
    headers: { [e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER]: e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE },
  });

  expect(res.ok(), `seeding a product (${state}) failed: ${await res.text()}`).toBe(true);
}
