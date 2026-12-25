import type { OrganizationSubscription } from "@huglead/db";
import { e2e, httpStatus, time } from "@huglead/shared/constants";
import {
  OrganizationPlanStatusSchema,
  type OrganizationDto,
  type OrganizationListResponse,
  type SuccessResponse,
} from "@huglead/shared/dtos";
import type { SeedOrganizationSubscriptionE2eBody } from "@huglead/shared/validators";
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
const { prisma } = await import("@huglead/db");

const ownerEmail = `e2e-seams-owner-${randomUUID()}@example.com`;
const slugPrefix = `s${randomUUID().slice(0, 6)}`;
const FIXTURE_HEADERS = {
  [e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER]: e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE,
};
const MONTH_DAYS = { min: 28, max: 31 };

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

async function createOrganization(): Promise<string> {
  const organization = await prisma.organization.create({
    data: {
      name: "E2E Seams",
      slug: `${slugPrefix}-${randomUUID().slice(0, 8)}`,
      members: { create: { userId: ownerId, role: "owner" } },
    },
  });

  return organization.id;
}

async function lapse(organizationId: string): Promise<Response> {
  return app.request(`/api/e2e/organizations/${organizationId}/lapsed`, {
    method: "PUT",
    headers: FIXTURE_HEADERS,
  });
}

async function seedSubscription(
  organizationId: string,
  seed: SeedOrganizationSubscriptionE2eBody,
): Promise<Response> {
  return app.request(`/api/e2e/organizations/${organizationId}/subscription`, {
    method: "PUT",
    headers: { "content-type": "application/json", ...FIXTURE_HEADERS },
    body: JSON.stringify(seed),
  });
}

async function seedLeads(organizationId: string): Promise<Response> {
  return app.request(`/api/e2e/organizations/${organizationId}/leads`, {
    method: "PUT",
    headers: FIXTURE_HEADERS,
  });
}

async function readOrganization(organizationId: string): Promise<OrganizationDto | undefined> {
  const res = await app.request("/api/organizations");
  const json = (await res.json()) as OrganizationListResponse;

  return json.data.find((organization) => organization.id === organizationId);
}

function readSubscription(organizationId: string): Promise<OrganizationSubscription> {
  return prisma.organizationSubscription.findUniqueOrThrow({ where: { organizationId } });
}

function periodDays(row: OrganizationSubscription): number {
  const start = row.currentPeriodStart?.getTime() ?? Number.NaN;
  const end = row.currentPeriodEnd?.getTime() ?? Number.NaN;

  return (end - start) / time.ONE_DAY;
}

function expectSeededRow(
  row: OrganizationSubscription,
  seed: SeedOrganizationSubscriptionE2eBody,
): void {
  const pendingCancel = seed.pendingCancel ?? false;

  expect(row).toMatchObject({
    status: seed.status,
    plan: "organization",
    billingInterval: "month",
    pendingCancel,
    pendingEffectiveAt: pendingCancel ? row.currentPeriodEnd : null,
  });
  expect(periodDays(row)).toBeGreaterThanOrEqual(MONTH_DAYS.min);
  expect(periodDays(row)).toBeLessThanOrEqual(MONTH_DAYS.max);
}

const seedArbitrary: fc.Arbitrary<SeedOrganizationSubscriptionE2eBody> = fc.record(
  {
    status: fc.constantFrom(...OrganizationPlanStatusSchema.options),
    pendingCancel: fc.boolean(),
  },
  { requiredKeys: ["status"] },
);

beforeAll(async () => {
  const owner = await prisma.user.create({
    data: { id: randomUUID(), email: ownerEmail, name: "E2E Seams Owner", emailVerified: true },
  });
  ownerId = owner.id;
});

afterAll(async () => {
  await prisma.organization.deleteMany({ where: { members: { some: { userId: ownerId } } } });
  await prisma.user.deleteMany({ where: { id: ownerId } });
  await prisma.$disconnect();
});

beforeEach(() => {
  mockGetSession.mockReset();
  mockGetSession.mockResolvedValue(authedSession(ownerId, ownerEmail));
});

describe("PUT /api/e2e/organizations/:organizationId/leads (integration)", () => {
  it("gives the organization a ready and a replied lead with a message to send", async () => {
    const organizationId = await createOrganization();

    const res = await seedLeads(organizationId);

    expect(res.status).toBe(httpStatus.OK);
    const leads = await prisma.lead.findMany({
      where: { organizationId },
      include: { person: true, product: true, topSignal: true },
      orderBy: { status: "asc" },
    });
    expect(leads).toMatchObject(
      ["ready", "replied"].map((status) => ({
        channel: "direct",
        messages: { direct: { text: expect.any(String) } },
        person: { name: expect.any(String) },
        product: { status: "ready" },
        status,
        topSignal: { kind: "asking", source: "reddit" },
      })),
    );
  });

  it("adds the leads to the product the organization already has, and leaves it as it is", async () => {
    const organizationId = await createOrganization();
    const product = await prisma.product.create({
      data: {
        competitors: [],
        exclusions: [],
        name: "Acme",
        organizationId,
        painPoints: [],
        status: "building",
      },
    });

    await seedLeads(organizationId);

    await expect(prisma.product.findMany({ where: { organizationId } })).resolves.toEqual([
      product,
    ]);
    await expect(prisma.lead.count({ where: { productId: product.id } })).resolves.toBe(2);
  });
});

describe("PUT /api/e2e/organizations/:organizationId/lapsed (integration)", () => {
  it("restricts an organization that never subscribed without sending its owner to onboarding", async () => {
    const organizationId = await createOrganization();

    const res = await lapse(organizationId);

    expect(res.status).toBe(httpStatus.OK);
    expect((await res.json()) as SuccessResponse).toEqual({ success: true });
    expect(await readOrganization(organizationId)).toMatchObject({
      accessState: "restricted",
      onboardingRequired: false,
    });
    expect(await readSubscription(organizationId)).toMatchObject({ status: "canceled" });
  });

  it("replaces an organization's live subscription with a canceled one", async () => {
    const organizationId = await createOrganization();
    await prisma.organizationSubscription.create({
      data: {
        organizationId,
        plan: "organization",
        status: "active",
        paddleSubscriptionId: `sub_${organizationId}`,
      },
    });

    const res = await lapse(organizationId);

    expect(res.status).toBe(httpStatus.OK);
    expect(await readOrganization(organizationId)).toMatchObject({ accessState: "restricted" });
    expect(await readSubscription(organizationId)).toMatchObject({ status: "canceled" });
  });
});

describe("PUT /api/e2e/organizations/:organizationId/subscription (integration)", () => {
  it(
    "leaves the organization holding exactly the last subscription seeded, whatever it held before",
    async () => {
      await fc.assert(
        fc.asyncProperty(seedArbitrary, seedArbitrary, async (first, last) => {
          const organizationId = await createOrganization();

          expect((await seedSubscription(organizationId, first)).status).toBe(httpStatus.OK);
          expect((await seedSubscription(organizationId, last)).status).toBe(httpStatus.OK);

          expectSeededRow(await readSubscription(organizationId), last);
        }),
        {
          numRuns: 20,
          examples: [[{ status: "active" }, { status: "paused", pendingCancel: true }]],
        },
      );
    },
    time.ONE_MINUTE,
  );
});
