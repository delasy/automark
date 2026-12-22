import { e2e } from "@automark/shared/constants";
import type { SeedTeamSubscriptionE2eBody } from "@automark/shared/validators";
import type { APIRequestContext, Page, Request } from "@playwright/test";
import { ACTIVATION_POLL_TIMEOUT_MS } from "../../src/hooks/useTeamPlanActivationPending";
import { teamPlanActivationPendingKey } from "../../src/lib/storage-keys";
import { expect } from "../fixtures";

const FIXTURE_HEADERS = { [e2e.TEAM_FIXTURE_ACCESS_HEADER]: e2e.TEAM_FIXTURE_ACCESS_VALUE };

export async function lapseTeamViaApi(
  ownerRequest: APIRequestContext,
  teamId: string,
): Promise<void> {
  const res = await ownerRequest.put(`/api/e2e/teams/${teamId}/lapsed`, {
    headers: FIXTURE_HEADERS,
  });

  expect(res.ok(), `lapsing the team failed: ${await res.text()}`).toBe(true);
}

export async function seedTeamSubscriptionViaApi(
  ownerRequest: APIRequestContext,
  teamId: string,
  subscription: SeedTeamSubscriptionE2eBody,
): Promise<void> {
  const res = await ownerRequest.put(`/api/e2e/teams/${teamId}/subscription`, {
    data: subscription,
    headers: FIXTURE_HEADERS,
  });

  expect(
    res.ok(),
    `seeding a ${subscription.status} subscription failed: ${await res.text()}`,
  ).toBe(true);
}

export async function seedPlanActivationPending(page: Page, teamId: string): Promise<void> {
  await page.addInitScript(
    ({ key, pollUntil }) => window.localStorage.setItem(key, String(pollUntil)),
    {
      key: teamPlanActivationPendingKey(teamId),
      pollUntil: Date.now() + ACTIVATION_POLL_TIMEOUT_MS,
    },
  );
}

export function isPlanRead(request: Request, teamId: string): boolean {
  return (
    request.method() === "GET" &&
    new URL(request.url()).pathname === `/api/teams/${teamId}/subscription`
  );
}

export function waitForPlanRead(page: Page, teamId: string): Promise<Request> {
  return page.waitForRequest((request) => isPlanRead(request, teamId));
}
