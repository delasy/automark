import {
  authStorageStatePath,
  e2e,
  e2eBaseOrganizationSlug,
  httpStatus,
} from "@huglead/shared/constants";
import {
  OrganizationListResponseSchema,
  OrganizationResponseSchema,
  type OrganizationDto,
} from "@huglead/shared/dtos";
import type { APIRequestContext } from "@playwright/test";
import { request as apiRequest, expect, test as setup } from "@playwright/test";
import { apiBaseUrl, webOrigin } from "./fixtures";

async function listOrganizations(ctx: APIRequestContext): Promise<ReadonlyArray<OrganizationDto>> {
  const res = await ctx.get("/api/organizations");
  expect(res.ok()).toBeTruthy();
  return OrganizationListResponseSchema.parse(await res.json()).data;
}

async function createBaseOrganization(
  ctx: APIRequestContext,
  name: string,
  slug: string,
): Promise<OrganizationDto> {
  const res = await ctx.post("/api/organizations", {
    data: { name, slug },
    headers: { [e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER]: e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE },
  });

  expect(res.status(), `creating the base organization ${slug} failed: ${await res.text()}`).toBe(
    httpStatus.CREATED,
  );
  return OrganizationResponseSchema.parse(await res.json()).data;
}

async function restoreBaseSubscription(
  ctx: APIRequestContext,
  organization: OrganizationDto,
): Promise<void> {
  const res = await ctx.put(`/api/e2e/organizations/${organization.id}/subscription`, {
    data: { status: "active" },
    headers: { [e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER]: e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE },
  });

  expect(
    res.ok(),
    `restoring the base organization ${organization.slug} failed: ${await res.text()}`,
  ).toBeTruthy();
}

async function resetToBaseOrganization(
  ctx: APIRequestContext,
  index: number,
  name: string,
): Promise<void> {
  const slug = e2eBaseOrganizationSlug(index);
  const organizations = await listOrganizations(ctx);
  const reused = organizations.find((organization) => organization.slug === slug);
  const base = reused ?? (await createBaseOrganization(ctx, name, slug));

  if (reused !== undefined) {
    await restoreBaseSubscription(ctx, reused);
  }

  for (const organization of organizations) {
    if (organization.id !== base.id && organization.viewerRole === "owner") {
      await ctx.delete(`/api/organizations/${organization.id}`);
    }
  }

  const seen = await ctx.post(`/api/organizations/${base.id}/seen`);
  expect(seen.ok()).toBeTruthy();
}

setup("authenticate", async ({}, testInfo) => {
  const users = e2e.TEST_USERS.slice(0, testInfo.config.workers);

  await Promise.all(
    users.map(async (user, index) => {
      const ctx = await apiRequest.newContext({
        baseURL: apiBaseUrl,
        extraHTTPHeaders: {
          Origin: webOrigin,
        },
      });

      try {
        await ctx.post("/api/auth/sign-up/email", {
          data: {
            email: user.email,
            password: user.password,
            name: user.name,
          },
          failOnStatusCode: false,
        });

        const res = await ctx.post("/api/auth/sign-in/email", {
          data: {
            email: user.email,
            password: user.password,
          },
        });

        expect(res.ok()).toBeTruthy();
        await resetToBaseOrganization(ctx, index, `${user.name}'s Organization`);
        await ctx.storageState({ path: authStorageStatePath(index) });
      } finally {
        await ctx.dispose();
      }
    }),
  );
});
