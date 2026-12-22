import type { TeamSubscription } from "@automark/db";
import { e2e, httpStatus, time } from "@automark/shared/constants";
import {
  BillingIntervalSchema,
  TeamPlanKeySchema,
  TeamPlanStatusSchema,
  type SuccessResponse,
  type TeamDto,
  type TeamListResponse,
} from "@automark/shared/dtos";
import type { SeedTeamSubscriptionE2eBody } from "@automark/shared/validators";
import fc from "fast-check";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetSession } = vi.hoisted(() => ({
  mockGetSession: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("../../src/lib/auth.js", () => ({
  auth: {
    api: { getSession: async () => ({ headers: new Headers(), response: await mockGetSession() }) },
    handler: vi.fn(),
  },
}));

const { app } = await import("../../src/app.js");
const { prisma } = await import("@automark/db");

const ownerEmail = `e2e-seams-owner-${randomUUID()}@example.com`;
const slugPrefix = `s${randomUUID().slice(0, 6)}`;
const FIXTURE_HEADERS = { [e2e.TEAM_FIXTURE_ACCESS_HEADER]: e2e.TEAM_FIXTURE_ACCESS_VALUE };
const MONTH_DAYS = { min: 28, max: 31 };
const YEAR_DAYS = { min: 365, max: 366 };

let ownerId: string;

function authedSession(id: string, email: string) {
  return {
    user: {
      id,
      email,
      name: "E2E Seams Owner",
      emailVerified: true,
      createdAt: new Date("2026-04-01T00:00:00.000Z"),
      updatedAt: new Date("2026-04-01T00:00:00.000Z"),
      image: null,
    },
    session: { id: "s_1", userId: id, expiresAt: new Date("2099-01-01T00:00:00.000Z") },
  };
}

async function createTeam(): Promise<string> {
  const team = await prisma.team.create({
    data: {
      name: "E2E Seams",
      slug: `${slugPrefix}-${randomUUID().slice(0, 8)}`,
      members: { create: { userId: ownerId, role: "owner" } },
    },
  });

  return team.id;
}

async function lapse(teamId: string): Promise<Response> {
  return app.request(`/api/e2e/teams/${teamId}/lapsed`, {
    method: "PUT",
    headers: FIXTURE_HEADERS,
  });
}

async function seedSubscription(
  teamId: string,
  seed: SeedTeamSubscriptionE2eBody,
): Promise<Response> {
  return app.request(`/api/e2e/teams/${teamId}/subscription`, {
    method: "PUT",
    headers: { "content-type": "application/json", ...FIXTURE_HEADERS },
    body: JSON.stringify(seed),
  });
}

async function readTeam(teamId: string): Promise<TeamDto | undefined> {
  const res = await app.request("/api/teams");
  const json = (await res.json()) as TeamListResponse;

  return json.data.find((team) => team.id === teamId);
}

function readSubscription(teamId: string): Promise<TeamSubscription> {
  return prisma.teamSubscription.findUniqueOrThrow({ where: { teamId } });
}

function periodDays(row: TeamSubscription): number {
  const start = row.currentPeriodStart?.getTime() ?? Number.NaN;
  const end = row.currentPeriodEnd?.getTime() ?? Number.NaN;

  return (end - start) / time.ONE_DAY;
}

function expectSeededRow(row: TeamSubscription, seed: SeedTeamSubscriptionE2eBody): void {
  const interval = seed.interval ?? "month";
  const pendingCancel = seed.pendingCancel ?? false;
  const span = interval === "year" ? YEAR_DAYS : MONTH_DAYS;

  expect(row).toMatchObject({
    status: seed.status,
    plan: seed.plan,
    billingInterval: interval,
    pendingCancel,
    pendingEffectiveAt: pendingCancel ? row.currentPeriodEnd : null,
  });
  expect(periodDays(row)).toBeGreaterThanOrEqual(span.min);
  expect(periodDays(row)).toBeLessThanOrEqual(span.max);
}

const seedArbitrary: fc.Arbitrary<SeedTeamSubscriptionE2eBody> = fc.record(
  {
    status: fc.constantFrom(...TeamPlanStatusSchema.options),
    plan: fc.constantFrom(...TeamPlanKeySchema.options),
    interval: fc.constantFrom(...BillingIntervalSchema.options),
    pendingCancel: fc.boolean(),
  },
  { requiredKeys: ["status", "plan"] },
);

beforeAll(async () => {
  const owner = await prisma.user.create({
    data: { id: randomUUID(), email: ownerEmail, name: "E2E Seams Owner", emailVerified: true },
  });
  ownerId = owner.id;
});

afterAll(async () => {
  await prisma.team.deleteMany({ where: { members: { some: { userId: ownerId } } } });
  await prisma.user.deleteMany({ where: { id: ownerId } });
  await prisma.$disconnect();
});

beforeEach(() => {
  mockGetSession.mockReset();
  mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
});

describe("PUT /api/e2e/teams/:teamId/lapsed (integration)", () => {
  it("restricts a team that never subscribed without sending its owner to onboarding", async () => {
    const teamId = await createTeam();

    const res = await lapse(teamId);

    expect(res.status).toBe(httpStatus.OK);
    expect((await res.json()) as SuccessResponse).toEqual({ success: true });
    expect(await readTeam(teamId)).toMatchObject({
      accessState: "restricted",
      onboardingRequired: false,
    });
    expect(await readSubscription(teamId)).toMatchObject({ status: "canceled" });
  });

  it("replaces a team's live subscription with a canceled one", async () => {
    const teamId = await createTeam();
    await prisma.teamSubscription.create({
      data: { teamId, plan: "business", status: "active", paddleSubscriptionId: `sub_${teamId}` },
    });

    const res = await lapse(teamId);

    expect(res.status).toBe(httpStatus.OK);
    expect(await readTeam(teamId)).toMatchObject({ accessState: "restricted" });
    expect(await readSubscription(teamId)).toMatchObject({ status: "canceled" });
  });
});

describe("PUT /api/e2e/teams/:teamId/subscription (integration)", () => {
  it(
    "leaves the team holding exactly the last subscription seeded, whatever it held before",
    async () => {
      await fc.assert(
        fc.asyncProperty(seedArbitrary, seedArbitrary, async (first, last) => {
          const teamId = await createTeam();

          expect((await seedSubscription(teamId, first)).status).toBe(httpStatus.OK);
          expect((await seedSubscription(teamId, last)).status).toBe(httpStatus.OK);

          expectSeededRow(await readSubscription(teamId), last);
        }),
        {
          numRuns: 20,
          examples: [
            [
              { status: "active", plan: "team" },
              { status: "paused", plan: "business", interval: "year", pendingCancel: true },
            ],
          ],
        },
      );
    },
    time.ONE_MINUTE,
  );
});
