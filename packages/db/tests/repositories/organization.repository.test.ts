import {
  BillingIntervalSchema,
  OrganizationPlanKeySchema,
  OrganizationPlanStatusSchema,
  OrganizationRoleSchema,
  type OrganizationSubscriptionStatus,
} from "@huglead/storage-values";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  organizationAccessSelect,
  OrganizationRepository,
  type PreviewUseInput,
} from "../../src/repositories/organization.repository.js";
import {
  seedLead,
  seedMember,
  seedOrganization,
  seedProduct,
  seedQuery,
  seedSubscription,
  seedUser,
} from "../helpers/d1-fixtures.js";
import { readPlans } from "../helpers/query-plan.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();
const PROPERTY_TIMEOUT_MS = 60_000;

interface DeletionSeed {
  deletedAt?: Date | null;
  logoKey?: string | null;
  status?: OrganizationSubscriptionStatus;
  updatedAt?: Date;
}

function organizations(): OrganizationRepository {
  return new OrganizationRepository(d1.client);
}

async function liveOrganizationAccess(organizationId: string) {
  return d1.client.organization.findFirst({
    where: { id: organizationId, deletedAt: null },
    select: organizationAccessSelect,
  });
}

async function liveOrganizationForMember(organizationId: string, userId: string) {
  return d1.client.organization.findFirst({
    where: { id: organizationId, deletedAt: null, members: { some: { userId } } },
    include: { members: { where: { userId }, select: { role: true }, take: 1 } },
  });
}

async function seedOwnedOrganizations(userId: string, deleted: readonly boolean[]): Promise<void> {
  const ids = deleted.map((_, index) => `t_${userId}_${String(index)}`);

  await d1.client.organization.createMany({
    data: ids.map((id, index) => ({
      id,
      name: id,
      slug: id.replaceAll("_", "-"),
      deletedAt: deleted[index] === true ? new Date("2026-10-01T00:00:00.000Z") : null,
    })),
  });
  await d1.client.organizationMember.createMany({
    data: ids.map((organizationId) => ({ organizationId, userId, role: "owner" as const })),
  });
}

async function memberOrganizationIds(userId: string): Promise<string[]> {
  const rows = await d1.client.organizationMember.findMany({
    where: { userId, role: "owner" },
    select: { organizationId: true },
    orderBy: { organizationId: "asc" },
  });

  return rows.map((row) => row.organizationId);
}

describe("OrganizationRepository.createForOwnerWithinLimit on D1", () => {
  it("creates the organization with its owner membership while the owner is under the cap", async () => {
    await seedUser(d1.client, "u_1");

    const organization = await organizations().createForOwnerWithinLimit(
      { id: "t_new", name: "Huglead", slug: "huglead" },
      "u_1",
      { total: 1, unpaid: 1 },
    );

    expect(organization).toMatchObject({
      id: "t_new",
      name: "Huglead",
      slug: "huglead",
      deletedAt: null,
    });
    await expect(memberOrganizationIds("u_1")).resolves.toEqual(["t_new"]);
  });

  it(
    "matches a model of the cap: a create succeeds only while live organizations are under the limit",
    async () => {
      const scenario = fc.record({
        limit: fc.integer({ min: 1, max: 3 }),
        existing: fc.array(fc.boolean(), { maxLength: 4 }),
        attempts: fc.integer({ min: 1, max: 3 }),
      });
      let run = 0;

      await fc.assert(
        fc.asyncProperty(scenario, async ({ limit, existing, attempts }) => {
          run += 1;
          const owner = `u_cap${String(run)}`;
          await seedUser(d1.client, owner);
          await seedOwnedOrganizations(owner, existing);
          let live = existing.filter((deleted) => !deleted).length;
          let created = 0;

          for (let attempt = 0; attempt < attempts; attempt++) {
            const id = `t_${owner}_try${String(attempt)}`;
            const organization = await organizations().createForOwnerWithinLimit(
              { id, name: id, slug: id.replaceAll("_", "-") },
              owner,
              { total: limit, unpaid: limit },
            );
            const allowed = live < limit;

            expect(organization?.id ?? null).toBe(allowed ? id : null);
            live += allowed ? 1 : 0;
            created += allowed ? 1 : 0;
          }

          expect(await memberOrganizationIds(owner)).toHaveLength(existing.length + created);
        }),
        { numRuns: 12 },
      );
    },
    PROPERTY_TIMEOUT_MS,
  );

  it("lets only the creates under the cap through when they race", async () => {
    await seedUser(d1.client, "u_race");
    await seedOwnedOrganizations("u_race", [false]);

    const results = await Promise.all(
      Array.from({ length: 5 }, async (_, index) => {
        const id = `t_race_${String(index)}`;
        return organizations().createForOwnerWithinLimit({ id, name: id, slug: id }, "u_race", {
          total: 3,
          unpaid: 3,
        });
      }),
    );

    expect(results.filter((organization) => organization !== null)).toHaveLength(2);
    await expect(memberOrganizationIds("u_race")).resolves.toHaveLength(3);
  });

  it("returns null and inserts nothing when a live organization already holds the slug", async () => {
    await seedUser(d1.client, "u_1");
    await seedOrganization(d1.client, "t_taken", { slug: "huglead" });

    await expect(
      organizations().createForOwnerWithinLimit(
        { id: "t_new", name: "Huglead", slug: "huglead" },
        "u_1",
        { total: 3, unpaid: 3 },
      ),
    ).resolves.toBeNull();
    await expect(d1.client.organization.count({ where: { slug: "huglead" } })).resolves.toBe(1);
  });
});

describe("unpaid organizations of one owner on D1", () => {
  it("stops at the limit, however many creates race, and frees a place on payment", async () => {
    await seedUser(d1.client, "u_1");
    await seedOwnedOrganizations("u_1", [true, false]);
    await seedOrganization(d1.client, "t_joined");
    await seedMember(d1.client, "t_joined", "u_1", "admin");
    const create = async (id: string) =>
      organizations().createForOwnerWithinLimit({ id, name: id, slug: id }, "u_1", {
        total: 20,
        unpaid: 2,
      });

    const created = await Promise.all(["race-1", "race-2", "race-3"].map(create));
    expect(created.filter((organization) => organization !== null)).toHaveLength(1);

    await seedSubscription(d1.client, "t_u_1_1");
    await expect(create("next")).resolves.toMatchObject({ id: "next" });
    await d1.client.organizationSubscription.updateMany({ data: { status: "canceled" } });
    await expect(create("after-cancel")).resolves.toBeNull();
  });

  it("knows who owns a paying organization", async () => {
    await seedUser(d1.client, "u_1");
    await seedOwnedOrganizations("u_1", [false]);
    await seedOrganization(d1.client, "t_joined");
    await seedMember(d1.client, "t_joined", "u_1", "admin");
    await seedSubscription(d1.client, "t_joined");
    await expect(organizations().ownsPaying("u_1")).resolves.toBe(false);

    await seedSubscription(d1.client, "t_u_1_0");
    await expect(organizations().ownsPaying("u_1")).resolves.toBe(true);

    await d1.client.organizationSubscription.updateMany({ data: { status: "canceled" } });
    await expect(organizations().ownsPaying("u_1")).resolves.toBe(false);
  });
});

describe("OrganizationRepository.usePreview on D1", () => {
  const NOW = new Date("2026-06-02T12:00:00.000Z");
  const EARLIER = new Date(NOW.getTime() - 60_000);
  const input: PreviewUseInput = {
    budget: { capMicros: 100, previewMicros: 50, since: EARLIER },
    maxUnpaid: 2,
    now: NOW,
    openSince: EARLIER,
    organizationId: "t_u_1_0",
    userId: "u_1",
  };

  async function previewUsedAt(id: string): Promise<Date | null> {
    const { previewUsedAt: usedAt } = await d1.client.organization.findUniqueOrThrow({
      where: { id },
    });
    return usedAt;
  }

  it("is used once, however many starts race, and can be given back", async () => {
    await seedUser(d1.client, "u_1");
    await seedOwnedOrganizations("u_1", [false]);

    const used = await Promise.all(
      Array.from({ length: 5 }, async () => organizations().usePreview(input)),
    );
    expect(used.filter(Boolean)).toHaveLength(1);
    await expect(previewUsedAt("t_u_1_0")).resolves.toEqual(NOW);

    await organizations().giveBackPreview("t_u_1_0", EARLIER);
    await expect(previewUsedAt("t_u_1_0")).resolves.toEqual(NOW);

    await organizations().giveBackPreview("t_u_1_0", NOW);
    await expect(organizations().usePreview(input)).resolves.toBe(true);
  });

  it("may be used again after its window when it never searched", async () => {
    await seedUser(d1.client, "u_1");
    await seedOwnedOrganizations("u_1", [false]);
    await organizations().usePreview({ ...input, now: EARLIER });

    await expect(
      organizations().usePreview({ ...input, openSince: new Date(EARLIER.getTime() - 1) }),
    ).resolves.toBe(false);

    const again = await Promise.all(
      Array.from({ length: 3 }, async () => organizations().usePreview(input)),
    );
    expect(again.filter(Boolean)).toHaveLength(1);
    await expect(previewUsedAt("t_u_1_0")).resolves.toEqual(NOW);
  });

  it.each<[string, Partial<typeof input>, () => Promise<void>]>([
    ["the organization is deleted", { organizationId: "t_u_1_1" }, async () => {}],
    ["someone else starts it", { userId: "u_2" }, async () => {}],
    [
      "it once had a subscription",
      {},
      async () => {
        await seedSubscription(d1.client, "t_u_1_0", { status: "canceled" });
      },
    ],
    [
      "it searched before",
      {},
      async () => {
        await seedProduct(d1.client, "p_1", "t_u_1_0");
        await seedQuery(d1.client, "q_1");
        await d1.client.productQuery.create({
          data: { organizationId: "t_u_1_0", productId: "p_1", queryId: "q_1", droppedAt: NOW },
        });
      },
    ],
    [
      "its owner has too many unpaid organizations",
      {},
      async () => {
        await seedOwnedOrganizations("u_1b", [false, false]);
        await d1.client.organizationMember.updateMany({
          where: { userId: "u_1b" },
          data: { userId: "u_1" },
        });
      },
    ],
    [
      "previews that are open hold the rest of the day's budget",
      {},
      async () => {
        await seedOrganization(d1.client, "t_open", { previewUsedAt: NOW });
        await d1.client.providerUsage.create({
          data: {
            provider: "treg",
            operation: "preview:posts",
            units: 1,
            costMicros: 1,
            createdAt: NOW,
          },
        });
      },
    ],
  ])("is refused when %s", async (_case, change, prepare) => {
    await seedUser(d1.client, "u_1");
    await seedUser(d1.client, "u_1b");
    await seedUser(d1.client, "u_2");
    await seedOwnedOrganizations("u_1", [false, true]);
    await seedMember(d1.client, "t_u_1_0", "u_2", "admin");
    await prepare();

    await expect(organizations().usePreview({ ...input, ...change })).resolves.toBe(false);
    await expect(previewUsedAt("t_u_1_0")).resolves.toBeNull();
  });
});

describe("OrganizationRepository lookups on D1", () => {
  it("finds a live organization by id, never a soft-deleted one", async () => {
    await seedOrganization(d1.client, "t_live");
    await seedOrganization(d1.client, "t_gone", {
      deletedAt: new Date("2026-10-01T00:00:00.000Z"),
    });

    await expect(organizations().findById("t_live")).resolves.toMatchObject({ id: "t_live" });
    await expect(organizations().findById("t_gone")).resolves.toBeNull();
  });

  it("projects an organization's cap access with a pending plan change", async () => {
    const pendingEffectiveAt = new Date("2026-12-01T00:00:00.000Z");
    await seedOrganization(d1.client, "t_cap");
    await d1.client.organizationSubscription.create({
      data: {
        organizationId: "t_cap",
        plan: "organization",
        status: "active",
        paddleSubscriptionId: "sub_cap",
        pendingPlan: "solo",
        pendingEffectiveAt,
      },
    });

    await expect(organizations().findCapAccessById("t_cap")).resolves.toEqual({
      id: "t_cap",
      subscription: {
        plan: "organization",
        status: "active",
        pendingPlan: "solo",
        pendingEffectiveAt,
      },
    });
    await expect(organizations().findCapAccessById("t_missing")).resolves.toBeNull();
  });

  it("shows a member their live organizations newest first with only their own role and access", async () => {
    await seedUser(d1.client, "u_viewer");
    await seedUser(d1.client, "u_other");
    await seedOrganization(d1.client, "t_old", { createdAt: new Date("2026-01-01T00:00:00.000Z") });
    await seedOrganization(d1.client, "t_new", { createdAt: new Date("2026-02-01T00:00:00.000Z") });
    await seedOrganization(d1.client, "t_deleted", {
      deletedAt: new Date("2026-03-01T00:00:00.000Z"),
    });
    await seedOrganization(d1.client, "t_foreign");
    await seedMember(d1.client, "t_old", "u_viewer", "admin");
    await seedMember(d1.client, "t_old", "u_other", "owner");
    await seedMember(d1.client, "t_new", "u_viewer", "member");
    await seedMember(d1.client, "t_deleted", "u_viewer", "owner");
    await seedMember(d1.client, "t_foreign", "u_other", "owner");
    await d1.client.organizationSubscription.create({
      data: {
        organizationId: "t_new",
        plan: "solo",
        status: "active",
        paddleSubscriptionId: "sub_new",
      },
    });

    const listed = await organizations().listForUser("u_viewer");
    const { organizations: withAccess } =
      await organizations().listWithAccessAndLastOrganizationForUser("u_viewer");

    expect(listed.map((organization) => [organization.id, organization.members])).toEqual([
      ["t_new", [{ role: "member" }]],
      ["t_old", [{ role: "admin" }]],
    ]);
    expect(
      withAccess.map((organization) => [
        organization.id,
        organization.members,
        organization.subscription,
      ]),
    ).toEqual([
      ["t_new", [{ role: "member" }], { plan: "solo", status: "active" }],
      ["t_old", [{ role: "admin" }], null],
    ]);
  });
});

const GUARD_USERS = 2;
const GUARD_DATES = fc.date({
  min: new Date("2000-01-01T00:00:00.000Z"),
  max: new Date("2099-12-31T23:59:59.999Z"),
  noInvalidDate: true,
});

const guardOrganizations = fc.array(
  fc.record({
    deleted: fc.boolean(),
    createdAt: GUARD_DATES,
    onboardingPlan: fc.option(fc.constantFrom(...OrganizationPlanKeySchema.options), { nil: null }),
    onboardingBillingInterval: fc.option(fc.constantFrom(...BillingIntervalSchema.options), {
      nil: null,
    }),
    logoKey: fc.option(fc.uuid(), { nil: null }),
    previewUsedAt: fc.option(GUARD_DATES, { nil: null }),
    subscription: fc.option(
      fc.record({
        plan: fc.constantFrom(...OrganizationPlanKeySchema.options),
        status: fc.constantFrom(...OrganizationPlanStatusSchema.options),
      }),
      { nil: null },
    ),
    roles: fc.array(fc.option(fc.constantFrom(...OrganizationRoleSchema.options), { nil: null }), {
      minLength: GUARD_USERS,
      maxLength: GUARD_USERS,
    }),
  }),
  { minLength: 1, maxLength: 3 },
);

describe("OrganizationRepository.findMembershipAccess on D1", () => {
  it(
    "returns the member's live organization with its access, and null exactly when the user isn't a member of the live organization",
    async () => {
      let run = 0;

      await fc.assert(
        fc.asyncProperty(guardOrganizations, async (organizationStates) => {
          run += 1;
          const tag = `guard${String(run)}`;
          const userIds = Array.from(
            { length: GUARD_USERS },
            (_, index) => `u_${tag}_${String(index)}`,
          );
          const organizationIds = organizationStates.map((_, index) => `t_${tag}_${String(index)}`);

          for (const userId of userIds) {
            await seedUser(d1.client, userId);
          }

          for (const [index, state] of organizationStates.entries()) {
            const organizationId = `t_${tag}_${String(index)}`;
            await seedOrganization(d1.client, organizationId, {
              deletedAt: state.deleted ? new Date("2026-10-02T00:00:00.000Z") : null,
              createdAt: state.createdAt,
              onboardingPlan: state.onboardingPlan,
              onboardingBillingInterval: state.onboardingBillingInterval,
              logoKey: state.logoKey,
              previewUsedAt: state.previewUsedAt,
            });

            for (const [userIndex, role] of state.roles.entries()) {
              const userId = userIds[userIndex];
              if (role !== null && userId !== undefined) {
                await seedMember(d1.client, organizationId, userId, role);
              }
            }

            if (state.subscription !== null) {
              await d1.client.organizationSubscription.create({
                data: {
                  organizationId,
                  paddleSubscriptionId: `sub_${organizationId}`,
                  ...state.subscription,
                },
              });
            }
          }

          for (const [organizationIndex, organizationId] of [
            ...organizationIds,
            `t_${tag}_absent`,
          ].entries()) {
            const state = organizationStates[organizationIndex];
            const access = await liveOrganizationAccess(organizationId);

            for (const [userIndex, userId] of [...userIds, `u_${tag}_absent`].entries()) {
              const member =
                state !== undefined && !state.deleted && (state.roles[userIndex] ?? null) !== null;
              const organization = await liveOrganizationForMember(organizationId, userId);

              expect(organization !== null).toBe(member);
              await expect(
                organizations().findMembershipAccess(organizationId, userId),
              ).resolves.toEqual(organization === null ? null : { organization, access });
            }
          }
        }),
        { numRuns: 15 },
      );
    },
    PROPERTY_TIMEOUT_MS,
  );

  it("reads a member's organization and plan access in one statement", async () => {
    await seedUser(d1.client, "u_1");
    await seedOrganization(d1.client, "t_1");
    await seedMember(d1.client, "t_1", "u_1", "member");
    await d1.client.organizationSubscription.create({
      data: {
        organizationId: "t_1",
        plan: "organization",
        status: "active",
        paddleSubscriptionId: "sub_1",
      },
    });
    d1.resetStatements();

    await expect(organizations().findMembershipAccess("t_1", "u_1")).resolves.toMatchObject({
      organization: { id: "t_1", members: [{ role: "member" }] },
      access: { id: "t_1", subscription: { plan: "organization", status: "active" } },
    });
    expect(d1.statements).toHaveLength(1);
  });

  it("rejects a stored membership whose role is not an organization role", async () => {
    await seedUser(d1.client, "u_1");
    await seedOrganization(d1.client, "t_1");
    await d1.client.$executeRaw`
      INSERT INTO "organization_member" ("id", "organizationId", "userId", "role", "createdAt")
      VALUES ('m_1', 't_1', 'u_1', 'guest', '2026-04-01T00:00:00.000+00:00')
    `;

    await expect(organizations().findMembershipAccess("t_1", "u_1")).rejects.toThrow(
      "findMembershipAccess returned unexpected rows",
    );
  });
});

const viewerOrganizations = fc.uniqueArray(
  fc.record({
    createdAt: GUARD_DATES,
    deleted: fc.boolean(),
    viewerRole: fc.option(fc.constantFrom(...OrganizationRoleSchema.options), { nil: null }),
    otherRole: fc.option(fc.constantFrom(...OrganizationRoleSchema.options), { nil: null }),
    onboardingPlan: fc.option(fc.constantFrom(...OrganizationPlanKeySchema.options), { nil: null }),
    onboardingBillingInterval: fc.option(fc.constantFrom(...BillingIntervalSchema.options), {
      nil: null,
    }),
    subscription: fc.option(
      fc.record({
        plan: fc.constantFrom(...OrganizationPlanKeySchema.options),
        status: fc.constantFrom(...OrganizationPlanStatusSchema.options),
      }),
      { nil: null },
    ),
  }),
  { selector: (organization) => organization.createdAt.getTime(), maxLength: 4 },
);

describe("OrganizationRepository.listWithAccessAndLastOrganizationForUser on D1", () => {
  it(
    "returns the organizations and last organization the Prisma organization list and user read returned, for any organizations, memberships and plans",
    async () => {
      let run = 0;

      await fc.assert(
        fc.asyncProperty(
          viewerOrganizations,
          fc.option(fc.nat(), { nil: null }),
          async (organizationStates, lastPick) => {
            run += 1;
            const tag = `last${String(run)}`;
            const viewer = `u_${tag}_viewer`;
            const other = `u_${tag}_other`;
            const organizationIds = organizationStates.map(
              (_, index) => `t_${tag}_${String(index)}`,
            );
            await seedUser(d1.client, viewer);
            await seedUser(d1.client, other);

            for (const [index, state] of organizationStates.entries()) {
              const organizationId = `t_${tag}_${String(index)}`;
              const { viewerRole, otherRole, subscription, deleted, ...columns } = state;
              await seedOrganization(d1.client, organizationId, {
                ...columns,
                deletedAt: deleted ? new Date("2026-10-02T00:00:00.000Z") : null,
              });

              if (viewerRole !== null) {
                await seedMember(d1.client, organizationId, viewer, viewerRole);
              }

              if (otherRole !== null) {
                await seedMember(d1.client, organizationId, other, otherRole);
              }

              if (subscription !== null) {
                await d1.client.organizationSubscription.create({
                  data: {
                    organizationId,
                    paddleSubscriptionId: `sub_${organizationId}`,
                    ...subscription,
                  },
                });
              }
            }

            const lastOrganizationId =
              lastPick === null
                ? null
                : (organizationIds[lastPick % Math.max(organizationIds.length, 1)] ?? null);
            await d1.client.user.update({ where: { id: viewer }, data: { lastOrganizationId } });

            const before = await d1.client.organization.findMany({
              where: { deletedAt: null, members: { some: { userId: viewer } } },
              orderBy: { createdAt: "desc" },
              include: {
                members: { where: { userId: viewer }, select: { role: true }, take: 1 },
                subscription: { select: { plan: true, status: true } },
              },
            });
            const viewerRow = await d1.client.user.findUnique({ where: { id: viewer } });

            await expect(
              organizations().listWithAccessAndLastOrganizationForUser(viewer),
            ).resolves.toStrictEqual({
              lastOrganizationId:
                before.length === 0 ? null : (viewerRow?.lastOrganizationId ?? null),
              organizations: before,
            });
          },
        ),
        { numRuns: 20 },
      );
    },
    PROPERTY_TIMEOUT_MS,
  );

  it("reads the viewer's organizations with their plan access and the viewer's last organization in one statement", async () => {
    await seedUser(d1.client, "u_1");
    await seedOrganization(d1.client, "t_1");
    await seedOrganization(d1.client, "t_2", { createdAt: new Date("2027-01-01T00:00:00.000Z") });
    await seedMember(d1.client, "t_1", "u_1", "owner");
    await seedMember(d1.client, "t_2", "u_1", "member");
    await d1.client.user.update({ where: { id: "u_1" }, data: { lastOrganizationId: "t_1" } });
    d1.resetStatements();

    const { lastOrganizationId, organizations: listed } =
      await organizations().listWithAccessAndLastOrganizationForUser("u_1");

    expect(lastOrganizationId).toBe("t_1");
    expect(listed.map((organization) => organization.id)).toEqual(["t_2", "t_1"]);
    expect(d1.statements).toHaveLength(1);
  });

  it("rejects a stored membership whose role is not an organization role", async () => {
    await seedUser(d1.client, "u_1");
    await seedOrganization(d1.client, "t_1");
    await d1.client.$executeRaw`
      INSERT INTO "organization_member" ("id", "organizationId", "userId", "role", "createdAt")
      VALUES ('m_1', 't_1', 'u_1', 'guest', '2026-04-01T00:00:00.000+00:00')
    `;

    await expect(organizations().listWithAccessAndLastOrganizationForUser("u_1")).rejects.toThrow(
      "listWithAccessAndLastOrganizationForUser returned unexpected rows",
    );
  });
});

describe("OrganizationRepository slugs on D1", () => {
  it("counts live organizations holding a slug, optionally leaving out the organization being edited", async () => {
    await seedOrganization(d1.client, "t_a", { slug: "huglead" });
    await seedOrganization(d1.client, "t_b", {
      slug: "huglead",
      deletedAt: new Date("2026-10-01T00:00:00.000Z"),
    });

    await expect(organizations().countActiveBySlug("huglead", undefined)).resolves.toBe(1);
    await expect(organizations().countActiveBySlug("huglead", "t_a")).resolves.toBe(0);
  });

  it("finds membership only for a member of the live organization holding the slug", async () => {
    await seedUser(d1.client, "u_member");
    await seedUser(d1.client, "u_former");
    await seedUser(d1.client, "u_outsider");
    await seedOrganization(d1.client, "t_live", { slug: "huglead" });
    await seedOrganization(d1.client, "t_gone", {
      slug: "huglead",
      deletedAt: new Date("2026-10-01T00:00:00.000Z"),
    });
    await seedOrganization(d1.client, "t_other", { slug: "other" });
    await seedMember(d1.client, "t_live", "u_member");
    await seedMember(d1.client, "t_gone", "u_former", "owner");
    await seedMember(d1.client, "t_other", "u_outsider", "owner");

    await expect(organizations().isMemberBySlug("huglead", "u_member")).resolves.toBe(true);
    await expect(organizations().isMemberBySlug("huglead", "u_former")).resolves.toBe(false);
    await expect(organizations().isMemberBySlug("huglead", "u_outsider")).resolves.toBe(false);
    await expect(organizations().isMemberBySlug("nobody", "u_member")).resolves.toBe(false);
  });

  it("returns the taken live slugs among more candidates than one D1 statement can bind", async () => {
    await seedOrganization(d1.client, "t_a", { slug: "slug-7" });
    await seedOrganization(d1.client, "t_b", { slug: "slug-142" });
    await seedOrganization(d1.client, "t_c", {
      slug: "slug-9",
      deletedAt: new Date("2026-10-01T00:00:00.000Z"),
    });
    const candidates = Array.from({ length: 150 }, (_, index) => `slug-${String(index)}`);

    const taken = await organizations().listActiveSlugsIn(candidates);

    expect(taken.sort()).toEqual(["slug-142", "slug-7"]);
    await expect(organizations().listActiveSlugsIn([])).resolves.toEqual([]);
  });
});

describe("OrganizationRepository writes on D1", () => {
  it("creates, renames, records the onboarding plan and soft-deletes an organization", async () => {
    await organizations().create({ id: "t_1", name: "Alpha", slug: "alpha" });
    await organizations().update("t_1", { name: "Beta" });
    await organizations().setOnboardingPlan("t_1", "business", "year");

    await expect(organizations().findById("t_1")).resolves.toMatchObject({
      name: "Beta",
      onboardingPlan: "business",
      onboardingBillingInterval: "year",
    });

    await organizations().softDelete("t_1", "logos/t_1");

    await expect(organizations().findById("t_1")).resolves.toBeNull();
    await expect(
      d1.client.organization.findUnique({ where: { id: "t_1" } }),
    ).resolves.toMatchObject({
      deletedAt: expect.any(Date),
      logoKey: "logos/t_1",
    });
  });
});

describe("OrganizationRepository.replaceLogo on D1", () => {
  it("replaces only the logo that was read, and none of a deleted organization", async () => {
    await seedOrganization(d1.client, "t_empty");
    await seedOrganization(d1.client, "t_set", { logoKey: "logos/t_set/a.png" });
    await seedOrganization(d1.client, "t_gone", { deletedAt: new Date(), logoKey: "logos/t_gone" });

    await expect(organizations().replaceLogo("t_empty", null, "b")).resolves.toBe(true);
    await expect(organizations().replaceLogo("t_empty", null, "c")).resolves.toBe(false);
    await expect(organizations().replaceLogo("t_set", "logos/t_set/a.png", null)).resolves.toBe(
      true,
    );
    await expect(organizations().replaceLogo("t_gone", "logos/t_gone", null)).resolves.toBe(false);

    const rows = await d1.client.organization.findMany({ orderBy: { id: "asc" } });
    expect(rows.map(({ id, logoKey }) => [id, logoKey])).toEqual([
      ["t_empty", "b"],
      ["t_gone", "logos/t_gone"],
      ["t_set", null],
    ]);
  });
});

describe("OrganizationRepository unfinished deletions on D1", () => {
  const DELETED_AT = new Date("2026-10-01T00:00:00.000Z");

  function hoursLater(hours: number): Date {
    return new Date(DELETED_AT.getTime() + hours * 3_600_000);
  }

  async function seedDeletion(
    id: string,
    { deletedAt = DELETED_AT, logoKey = null, status, updatedAt = DELETED_AT }: DeletionSeed,
  ): Promise<void> {
    await seedOrganization(d1.client, id, { deletedAt, logoKey, updatedAt });

    if (status !== undefined) {
      await seedSubscription(d1.client, id, { status });
    }
  }

  async function listedIds(limit = 20): Promise<string[]> {
    return (await organizations().listUnfinishedDeletions(limit)).map(({ id }) => id);
  }

  it("finds deleted organizations with a logo or a subscription that is not canceled, and no other", async () => {
    const unfinished: Record<string, DeletionSeed> = {
      t_trialing: { status: "trialing" },
      t_active: { status: "active" },
      t_past_due: { status: "past_due" },
      t_paused: { status: "paused" },
      t_logo: { logoKey: "logos/t_logo" },
      t_canceled_logo: { logoKey: "logos/t_canceled_logo", status: "canceled" },
    };
    const others: Record<string, DeletionSeed> = {
      t_done: {},
      t_canceled: { status: "canceled" },
      t_live: { deletedAt: null, logoKey: "logos/t_live/a.png", status: "active" },
    };

    for (const [id, seed] of Object.entries({ ...unfinished, ...others })) {
      await seedDeletion(id, seed);
    }

    expect((await listedIds()).toSorted()).toEqual(Object.keys(unfinished).toSorted());

    for (const id of Object.keys(unfinished)) {
      await expect(organizations().findUnfinishedDeletion(id)).resolves.toMatchObject({ id });
    }

    for (const id of Object.keys(others)) {
      await expect(organizations().findUnfinishedDeletion(id)).resolves.toBeNull();
    }
  });

  it("lists the oldest first, and one that was just tried after all others", async () => {
    await seedDeletion("t_new", { status: "active", updatedAt: hoursLater(2) });
    await seedDeletion("t_old", { status: "active" });
    await seedDeletion("t_mid", { logoKey: "logos/t_mid", updatedAt: hoursLater(1) });
    await seedDeletion("t_live", { deletedAt: null, status: "active" });

    await expect(listedIds(2)).resolves.toEqual(["t_old", "t_mid"]);

    await organizations().postponeDeletions(["t_old", "t_live"]);

    await expect(listedIds()).resolves.toEqual(["t_mid", "t_new", "t_old"]);
    await expect(
      d1.client.organization.findUniqueOrThrow({ where: { id: "t_live" } }),
    ).resolves.toMatchObject({ updatedAt: DELETED_AT });
  });

  it("clears the logo it was given, never a newer one, that of a live organization or after a recent deletion", async () => {
    await seedDeletion("t_same", { logoKey: "logos/t_same" });
    await seedDeletion("t_recent", { deletedAt: hoursLater(1), logoKey: "logos/t_recent" });
    await seedDeletion("t_newer", { logoKey: "logos/t_newer/late.png" });
    await seedDeletion("t_live", { deletedAt: null, logoKey: "logos/t_live" });

    for (const id of ["t_same", "t_recent", "t_newer", "t_live"]) {
      await organizations().clearDeletedLogo(id, `logos/${id}`, DELETED_AT);
    }

    const rows = await d1.client.organization.findMany({ orderBy: { id: "asc" } });
    expect(rows.map(({ id, logoKey }) => [id, logoKey])).toEqual([
      ["t_live", "logos/t_live"],
      ["t_newer", "logos/t_newer/late.png"],
      ["t_recent", "logos/t_recent"],
      ["t_same", null],
    ]);
  });
});

describe("OrganizationRepository.listPayingIdsWithLeads on D1", () => {
  it("lists each paying organization with a lead of the window and the statuses once", async () => {
    const createdSince = new Date("2026-06-01T07:00:00.000Z");
    const createdBefore = new Date("2026-06-02T07:00:00.000Z");
    const cases = [
      { id: "t_two_leads", leads: [{ createdAt: createdSince }, { createdAt: createdSince }] },
      { id: "t_late", leads: [{ createdAt: createdBefore }] },
      { id: "t_won", leads: [{ createdAt: createdSince, status: "won" }] },
      { id: "t_none", leads: [] },
      { id: "t_lapsed", leads: [{ createdAt: createdSince }], status: "canceled" },
      { id: "t_deleted", leads: [{ createdAt: createdSince }], deletedAt: createdSince },
    ] as const;

    for (const { id, leads, ...state } of cases) {
      await seedOrganization(d1.client, id, {
        deletedAt: "deletedAt" in state ? state.deletedAt : null,
      });
      await seedSubscription(d1.client, id, {
        status: "status" in state ? state.status : "past_due",
      });
      await seedProduct(d1.client, id, id);

      for (const [index, lead] of leads.entries()) {
        await seedLead(
          d1.client,
          `${id}_${String(index)}`,
          { organizationId: id, productId: id },
          lead,
        );
      }
    }

    await expect(
      organizations().listPayingIdsWithLeads({
        createdBefore,
        createdSince,
        statuses: ["new", "ready"],
      }),
    ).resolves.toEqual(["t_two_leads"]);
  });

  it("reads only the leads of the window, not all of an organization's leads", async () => {
    const plans = await readPlans(d1, async () =>
      organizations().listPayingIdsWithLeads({
        createdBefore: new Date("2026-06-02T07:00:00.000Z"),
        createdSince: new Date("2026-06-01T07:00:00.000Z"),
        statuses: ["new", "ready"],
      }),
    );

    expect(plans.flat().join("\n")).toContain(
      "lead_organizationId_createdAt_idx (organizationId=? AND createdAt>? AND createdAt<?)",
    );
  });
});
