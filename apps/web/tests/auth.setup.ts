import { authStorageStatePath, e2e, e2eBaseTeamSlug, httpStatus } from "@automark/shared/constants";
import { TeamListResponseSchema, TeamResponseSchema, type TeamDto } from "@automark/shared/dtos";
import type { APIRequestContext } from "@playwright/test";
import { request as apiRequest, expect, test as setup } from "@playwright/test";
import { apiBaseUrl, webOrigin } from "./fixtures";

async function listTeams(ctx: APIRequestContext): Promise<ReadonlyArray<TeamDto>> {
  const res = await ctx.get("/api/teams");
  expect(res.ok()).toBeTruthy();
  return TeamListResponseSchema.parse(await res.json()).data;
}

async function createBaseTeam(
  ctx: APIRequestContext,
  name: string,
  slug: string,
): Promise<TeamDto> {
  const res = await ctx.post("/api/teams", {
    data: { name, slug },
    headers: { [e2e.TEAM_FIXTURE_ACCESS_HEADER]: e2e.TEAM_FIXTURE_ACCESS_VALUE },
  });

  expect(res.status(), `creating the base team ${slug} failed: ${await res.text()}`).toBe(
    httpStatus.CREATED,
  );
  return TeamResponseSchema.parse(await res.json()).data;
}

async function restoreBaseSubscription(ctx: APIRequestContext, team: TeamDto): Promise<void> {
  const res = await ctx.put(`/api/e2e/teams/${team.id}/subscription`, {
    data: { plan: "team", status: "active" },
    headers: { [e2e.TEAM_FIXTURE_ACCESS_HEADER]: e2e.TEAM_FIXTURE_ACCESS_VALUE },
  });

  expect(res.ok(), `restoring the base team ${team.slug} failed: ${await res.text()}`).toBeTruthy();
}

async function resetToBaseTeam(ctx: APIRequestContext, index: number, name: string): Promise<void> {
  const slug = e2eBaseTeamSlug(index);
  const teams = await listTeams(ctx);
  const reused = teams.find((team) => team.slug === slug);
  const base = reused ?? (await createBaseTeam(ctx, name, slug));

  if (reused !== undefined) {
    await restoreBaseSubscription(ctx, reused);
  }

  for (const team of teams) {
    if (team.id !== base.id && team.viewerRole === "owner") {
      await ctx.delete(`/api/teams/${team.id}`);
    }
  }

  const seen = await ctx.post(`/api/teams/${base.id}/seen`);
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
        await resetToBaseTeam(ctx, index, `${user.name}'s Team`);
        await ctx.storageState({ path: authStorageStatePath(index) });
      } finally {
        await ctx.dispose();
      }
    }),
  );
});
