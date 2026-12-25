import {
  BillingIntervalSchema,
  TeamPlanKeySchema,
  TeamPlanStatusSchema,
  TeamRoleSchema,
} from "@huglead/storage-values";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { teamAccessSelect, TeamRepository } from "../../src/repositories/team.repository.js";
import {
  seedLead,
  seedMember,
  seedProduct,
  seedSubscription,
  seedTeam,
  seedUser,
} from "../helpers/d1-fixtures.js";
import { readPlans } from "../helpers/query-plan.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();
const PROPERTY_TIMEOUT_MS = 60_000;

function teams(): TeamRepository {
  return new TeamRepository(d1.client);
}

async function liveTeamAccess(teamId: string) {
  return d1.client.team.findFirst({
    where: { id: teamId, deletedAt: null },
    select: teamAccessSelect,
  });
}

async function liveTeamForMember(teamId: string, userId: string) {
  return d1.client.team.findFirst({
    where: { id: teamId, deletedAt: null, members: { some: { userId } } },
    include: { members: { where: { userId }, select: { role: true }, take: 1 } },
  });
}

async function seedOwnedTeams(userId: string, deleted: readonly boolean[]): Promise<void> {
  const ids = deleted.map((_, index) => `t_${userId}_${String(index)}`);

  await d1.client.team.createMany({
    data: ids.map((id, index) => ({
      id,
      name: id,
      slug: id.replaceAll("_", "-"),
      deletedAt: deleted[index] === true ? new Date("2026-10-01T00:00:00.000Z") : null,
    })),
  });
  await d1.client.teamMember.createMany({
    data: ids.map((teamId) => ({ teamId, userId, role: "owner" as const })),
  });
}

async function memberTeamIds(userId: string): Promise<string[]> {
  const rows = await d1.client.teamMember.findMany({
    where: { userId, role: "owner" },
    select: { teamId: true },
    orderBy: { teamId: "asc" },
  });

  return rows.map((row) => row.teamId);
}

describe("TeamRepository.createForOwnerWithinLimit on D1", () => {
  it("creates the team with its owner membership while the owner is under the cap", async () => {
    await seedUser(d1.client, "u_1");

    const team = await teams().createForOwnerWithinLimit(
      { id: "t_new", name: "Huglead", slug: "huglead" },
      "u_1",
      1,
    );

    expect(team).toMatchObject({
      id: "t_new",
      name: "Huglead",
      slug: "huglead",
      deletedAt: null,
    });
    await expect(memberTeamIds("u_1")).resolves.toEqual(["t_new"]);
  });

  it(
    "matches a model of the cap: a create succeeds only while live teams are under the limit",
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
          await seedOwnedTeams(owner, existing);
          let live = existing.filter((deleted) => !deleted).length;
          let created = 0;

          for (let attempt = 0; attempt < attempts; attempt++) {
            const id = `t_${owner}_try${String(attempt)}`;
            const team = await teams().createForOwnerWithinLimit(
              { id, name: id, slug: id.replaceAll("_", "-") },
              owner,
              limit,
            );
            const allowed = live < limit;

            expect(team?.id ?? null).toBe(allowed ? id : null);
            live += allowed ? 1 : 0;
            created += allowed ? 1 : 0;
          }

          expect(await memberTeamIds(owner)).toHaveLength(existing.length + created);
        }),
        { numRuns: 12 },
      );
    },
    PROPERTY_TIMEOUT_MS,
  );

  it("lets only the creates under the cap through when they race", async () => {
    await seedUser(d1.client, "u_race");
    await seedOwnedTeams("u_race", [false]);

    const results = await Promise.all(
      Array.from({ length: 5 }, async (_, index) => {
        const id = `t_race_${String(index)}`;
        return teams().createForOwnerWithinLimit({ id, name: id, slug: id }, "u_race", 3);
      }),
    );

    expect(results.filter((team) => team !== null)).toHaveLength(2);
    await expect(memberTeamIds("u_race")).resolves.toHaveLength(3);
  });

  it("returns null and inserts nothing when a live team already holds the slug", async () => {
    await seedUser(d1.client, "u_1");
    await seedTeam(d1.client, "t_taken", { slug: "huglead" });

    await expect(
      teams().createForOwnerWithinLimit(
        { id: "t_new", name: "Huglead", slug: "huglead" },
        "u_1",
        3,
      ),
    ).resolves.toBeNull();
    await expect(d1.client.team.count({ where: { slug: "huglead" } })).resolves.toBe(1);
  });
});

describe("TeamRepository lookups on D1", () => {
  it("finds a live team by id, never a soft-deleted one", async () => {
    await seedTeam(d1.client, "t_live");
    await seedTeam(d1.client, "t_gone", { deletedAt: new Date("2026-10-01T00:00:00.000Z") });

    await expect(teams().findById("t_live")).resolves.toMatchObject({ id: "t_live" });
    await expect(teams().findById("t_gone")).resolves.toBeNull();
  });

  it("projects a team's cap access with a pending plan change", async () => {
    const pendingEffectiveAt = new Date("2026-12-01T00:00:00.000Z");
    await seedTeam(d1.client, "t_cap");
    await d1.client.teamSubscription.create({
      data: {
        teamId: "t_cap",
        plan: "team",
        status: "active",
        paddleSubscriptionId: "sub_cap",
        pendingPlan: "solo",
        pendingEffectiveAt,
      },
    });

    await expect(teams().findCapAccessById("t_cap")).resolves.toEqual({
      id: "t_cap",
      subscription: { plan: "team", status: "active", pendingPlan: "solo", pendingEffectiveAt },
    });
    await expect(teams().findCapAccessById("t_missing")).resolves.toBeNull();
  });

  it("shows a member their live teams newest first with only their own role and access", async () => {
    await seedUser(d1.client, "u_viewer");
    await seedUser(d1.client, "u_other");
    await seedTeam(d1.client, "t_old", { createdAt: new Date("2026-01-01T00:00:00.000Z") });
    await seedTeam(d1.client, "t_new", { createdAt: new Date("2026-02-01T00:00:00.000Z") });
    await seedTeam(d1.client, "t_deleted", { deletedAt: new Date("2026-03-01T00:00:00.000Z") });
    await seedTeam(d1.client, "t_foreign");
    await seedMember(d1.client, "t_old", "u_viewer", "admin");
    await seedMember(d1.client, "t_old", "u_other", "owner");
    await seedMember(d1.client, "t_new", "u_viewer", "member");
    await seedMember(d1.client, "t_deleted", "u_viewer", "owner");
    await seedMember(d1.client, "t_foreign", "u_other", "owner");
    await d1.client.teamSubscription.create({
      data: { teamId: "t_new", plan: "solo", status: "active", paddleSubscriptionId: "sub_new" },
    });

    const listed = await teams().listForUser("u_viewer");
    const { teams: withAccess } = await teams().listWithAccessAndLastTeamForUser("u_viewer");

    expect(listed.map((team) => [team.id, team.members])).toEqual([
      ["t_new", [{ role: "member" }]],
      ["t_old", [{ role: "admin" }]],
    ]);
    expect(withAccess.map((team) => [team.id, team.members, team.subscription])).toEqual([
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

const guardTeams = fc.array(
  fc.record({
    deleted: fc.boolean(),
    createdAt: GUARD_DATES,
    onboardingPlan: fc.option(fc.constantFrom(...TeamPlanKeySchema.options), { nil: null }),
    onboardingBillingInterval: fc.option(fc.constantFrom(...BillingIntervalSchema.options), {
      nil: null,
    }),
    logoKey: fc.option(fc.uuid(), { nil: null }),
    previewUsedAt: fc.option(GUARD_DATES, { nil: null }),
    subscription: fc.option(
      fc.record({
        plan: fc.constantFrom(...TeamPlanKeySchema.options),
        status: fc.constantFrom(...TeamPlanStatusSchema.options),
      }),
      { nil: null },
    ),
    roles: fc.array(fc.option(fc.constantFrom(...TeamRoleSchema.options), { nil: null }), {
      minLength: GUARD_USERS,
      maxLength: GUARD_USERS,
    }),
  }),
  { minLength: 1, maxLength: 3 },
);

describe("TeamRepository.findMembershipAccess on D1", () => {
  it(
    "returns the member's live team with its access, and null exactly when the user isn't a member of the live team",
    async () => {
      let run = 0;

      await fc.assert(
        fc.asyncProperty(guardTeams, async (teamStates) => {
          run += 1;
          const tag = `guard${String(run)}`;
          const userIds = Array.from(
            { length: GUARD_USERS },
            (_, index) => `u_${tag}_${String(index)}`,
          );
          const teamIds = teamStates.map((_, index) => `t_${tag}_${String(index)}`);

          for (const userId of userIds) {
            await seedUser(d1.client, userId);
          }

          for (const [index, state] of teamStates.entries()) {
            const teamId = `t_${tag}_${String(index)}`;
            await seedTeam(d1.client, teamId, {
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
                await seedMember(d1.client, teamId, userId, role);
              }
            }

            if (state.subscription !== null) {
              await d1.client.teamSubscription.create({
                data: { teamId, paddleSubscriptionId: `sub_${teamId}`, ...state.subscription },
              });
            }
          }

          for (const [teamIndex, teamId] of [...teamIds, `t_${tag}_absent`].entries()) {
            const state = teamStates[teamIndex];
            const access = await liveTeamAccess(teamId);

            for (const [userIndex, userId] of [...userIds, `u_${tag}_absent`].entries()) {
              const member =
                state !== undefined && !state.deleted && (state.roles[userIndex] ?? null) !== null;
              const team = await liveTeamForMember(teamId, userId);

              expect(team !== null).toBe(member);
              await expect(teams().findMembershipAccess(teamId, userId)).resolves.toEqual(
                team === null ? null : { team, access },
              );
            }
          }
        }),
        { numRuns: 15 },
      );
    },
    PROPERTY_TIMEOUT_MS,
  );

  it("reads a member's team and plan access in one statement", async () => {
    await seedUser(d1.client, "u_1");
    await seedTeam(d1.client, "t_1");
    await seedMember(d1.client, "t_1", "u_1", "member");
    await d1.client.teamSubscription.create({
      data: { teamId: "t_1", plan: "team", status: "active", paddleSubscriptionId: "sub_1" },
    });
    d1.resetStatements();

    await expect(teams().findMembershipAccess("t_1", "u_1")).resolves.toMatchObject({
      team: { id: "t_1", members: [{ role: "member" }] },
      access: { id: "t_1", subscription: { plan: "team", status: "active" } },
    });
    expect(d1.statements).toHaveLength(1);
  });

  it("rejects a stored membership whose role is not a team role", async () => {
    await seedUser(d1.client, "u_1");
    await seedTeam(d1.client, "t_1");
    await d1.client.$executeRaw`
      INSERT INTO "team_member" ("id", "teamId", "userId", "role", "createdAt")
      VALUES ('m_1', 't_1', 'u_1', 'guest', '2026-04-01T00:00:00.000+00:00')
    `;

    await expect(teams().findMembershipAccess("t_1", "u_1")).rejects.toThrow(
      "findMembershipAccess returned unexpected rows",
    );
  });
});

const viewerTeams = fc.uniqueArray(
  fc.record({
    createdAt: GUARD_DATES,
    deleted: fc.boolean(),
    viewerRole: fc.option(fc.constantFrom(...TeamRoleSchema.options), { nil: null }),
    otherRole: fc.option(fc.constantFrom(...TeamRoleSchema.options), { nil: null }),
    onboardingPlan: fc.option(fc.constantFrom(...TeamPlanKeySchema.options), { nil: null }),
    onboardingBillingInterval: fc.option(fc.constantFrom(...BillingIntervalSchema.options), {
      nil: null,
    }),
    subscription: fc.option(
      fc.record({
        plan: fc.constantFrom(...TeamPlanKeySchema.options),
        status: fc.constantFrom(...TeamPlanStatusSchema.options),
      }),
      { nil: null },
    ),
  }),
  { selector: (team) => team.createdAt.getTime(), maxLength: 4 },
);

describe("TeamRepository.listWithAccessAndLastTeamForUser on D1", () => {
  it(
    "returns the teams and last team the Prisma team list and user read returned, for any teams, memberships and plans",
    async () => {
      let run = 0;

      await fc.assert(
        fc.asyncProperty(
          viewerTeams,
          fc.option(fc.nat(), { nil: null }),
          async (teamStates, lastPick) => {
            run += 1;
            const tag = `last${String(run)}`;
            const viewer = `u_${tag}_viewer`;
            const other = `u_${tag}_other`;
            const teamIds = teamStates.map((_, index) => `t_${tag}_${String(index)}`);
            await seedUser(d1.client, viewer);
            await seedUser(d1.client, other);

            for (const [index, state] of teamStates.entries()) {
              const teamId = `t_${tag}_${String(index)}`;
              const { viewerRole, otherRole, subscription, deleted, ...columns } = state;
              await seedTeam(d1.client, teamId, {
                ...columns,
                deletedAt: deleted ? new Date("2026-10-02T00:00:00.000Z") : null,
              });

              if (viewerRole !== null) {
                await seedMember(d1.client, teamId, viewer, viewerRole);
              }

              if (otherRole !== null) {
                await seedMember(d1.client, teamId, other, otherRole);
              }

              if (subscription !== null) {
                await d1.client.teamSubscription.create({
                  data: { teamId, paddleSubscriptionId: `sub_${teamId}`, ...subscription },
                });
              }
            }

            const lastTeamId =
              lastPick === null ? null : (teamIds[lastPick % Math.max(teamIds.length, 1)] ?? null);
            await d1.client.user.update({ where: { id: viewer }, data: { lastTeamId } });

            const before = await d1.client.team.findMany({
              where: { deletedAt: null, members: { some: { userId: viewer } } },
              orderBy: { createdAt: "desc" },
              include: {
                members: { where: { userId: viewer }, select: { role: true }, take: 1 },
                subscription: { select: { plan: true, status: true } },
              },
            });
            const viewerRow = await d1.client.user.findUnique({ where: { id: viewer } });

            await expect(teams().listWithAccessAndLastTeamForUser(viewer)).resolves.toStrictEqual({
              lastTeamId: before.length === 0 ? null : (viewerRow?.lastTeamId ?? null),
              teams: before,
            });
          },
        ),
        { numRuns: 20 },
      );
    },
    PROPERTY_TIMEOUT_MS,
  );

  it("reads the viewer's teams with their plan access and the viewer's last team in one statement", async () => {
    await seedUser(d1.client, "u_1");
    await seedTeam(d1.client, "t_1");
    await seedTeam(d1.client, "t_2", { createdAt: new Date("2027-01-01T00:00:00.000Z") });
    await seedMember(d1.client, "t_1", "u_1", "owner");
    await seedMember(d1.client, "t_2", "u_1", "member");
    await d1.client.user.update({ where: { id: "u_1" }, data: { lastTeamId: "t_1" } });
    d1.resetStatements();

    const { lastTeamId, teams: listed } = await teams().listWithAccessAndLastTeamForUser("u_1");

    expect(lastTeamId).toBe("t_1");
    expect(listed.map((team) => team.id)).toEqual(["t_2", "t_1"]);
    expect(d1.statements).toHaveLength(1);
  });

  it("rejects a stored membership whose role is not a team role", async () => {
    await seedUser(d1.client, "u_1");
    await seedTeam(d1.client, "t_1");
    await d1.client.$executeRaw`
      INSERT INTO "team_member" ("id", "teamId", "userId", "role", "createdAt")
      VALUES ('m_1', 't_1', 'u_1', 'guest', '2026-04-01T00:00:00.000+00:00')
    `;

    await expect(teams().listWithAccessAndLastTeamForUser("u_1")).rejects.toThrow(
      "listWithAccessAndLastTeamForUser returned unexpected rows",
    );
  });
});

describe("TeamRepository slugs on D1", () => {
  it("counts live teams holding a slug, optionally leaving out the team being edited", async () => {
    await seedTeam(d1.client, "t_a", { slug: "huglead" });
    await seedTeam(d1.client, "t_b", {
      slug: "huglead",
      deletedAt: new Date("2026-10-01T00:00:00.000Z"),
    });

    await expect(teams().countActiveBySlug("huglead", undefined)).resolves.toBe(1);
    await expect(teams().countActiveBySlug("huglead", "t_a")).resolves.toBe(0);
  });

  it("finds membership only for a member of the live team holding the slug", async () => {
    await seedUser(d1.client, "u_member");
    await seedUser(d1.client, "u_former");
    await seedUser(d1.client, "u_outsider");
    await seedTeam(d1.client, "t_live", { slug: "huglead" });
    await seedTeam(d1.client, "t_gone", {
      slug: "huglead",
      deletedAt: new Date("2026-10-01T00:00:00.000Z"),
    });
    await seedTeam(d1.client, "t_other", { slug: "other" });
    await seedMember(d1.client, "t_live", "u_member");
    await seedMember(d1.client, "t_gone", "u_former", "owner");
    await seedMember(d1.client, "t_other", "u_outsider", "owner");

    await expect(teams().isMemberBySlug("huglead", "u_member")).resolves.toBe(true);
    await expect(teams().isMemberBySlug("huglead", "u_former")).resolves.toBe(false);
    await expect(teams().isMemberBySlug("huglead", "u_outsider")).resolves.toBe(false);
    await expect(teams().isMemberBySlug("nobody", "u_member")).resolves.toBe(false);
  });

  it("returns the taken live slugs among more candidates than one D1 statement can bind", async () => {
    await seedTeam(d1.client, "t_a", { slug: "slug-7" });
    await seedTeam(d1.client, "t_b", { slug: "slug-142" });
    await seedTeam(d1.client, "t_c", {
      slug: "slug-9",
      deletedAt: new Date("2026-10-01T00:00:00.000Z"),
    });
    const candidates = Array.from({ length: 150 }, (_, index) => `slug-${String(index)}`);

    const taken = await teams().listActiveSlugsIn(candidates);

    expect(taken.sort()).toEqual(["slug-142", "slug-7"]);
    await expect(teams().listActiveSlugsIn([])).resolves.toEqual([]);
  });
});

describe("TeamRepository writes on D1", () => {
  it("creates, renames, records the onboarding plan and soft-deletes a team", async () => {
    await teams().create({ id: "t_1", name: "Alpha", slug: "alpha" });
    await teams().update("t_1", { name: "Beta" });
    await teams().setOnboardingPlan("t_1", "business", "year");

    await expect(teams().findById("t_1")).resolves.toMatchObject({
      name: "Beta",
      onboardingPlan: "business",
      onboardingBillingInterval: "year",
    });

    await teams().softDelete("t_1");

    await expect(teams().findById("t_1")).resolves.toBeNull();
    await expect(d1.client.team.findUnique({ where: { id: "t_1" } })).resolves.toMatchObject({
      deletedAt: expect.any(Date),
    });
  });
});

describe("TeamRepository.listPayingIdsWithLeads on D1", () => {
  it("lists each paying team with a lead of the window and the statuses once", async () => {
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
      await seedTeam(d1.client, id, { deletedAt: "deletedAt" in state ? state.deletedAt : null });
      await seedSubscription(d1.client, id, {
        status: "status" in state ? state.status : "past_due",
      });
      await seedProduct(d1.client, id, id);

      for (const [index, lead] of leads.entries()) {
        await seedLead(d1.client, `${id}_${String(index)}`, { teamId: id, productId: id }, lead);
      }
    }

    await expect(
      teams().listPayingIdsWithLeads({ createdBefore, createdSince, statuses: ["new", "ready"] }),
    ).resolves.toEqual(["t_two_leads"]);
  });

  it("reads only the leads of the window, not all of a team's leads", async () => {
    const plans = await readPlans(d1, async () =>
      teams().listPayingIdsWithLeads({
        createdBefore: new Date("2026-06-02T07:00:00.000Z"),
        createdSince: new Date("2026-06-01T07:00:00.000Z"),
        statuses: ["new", "ready"],
      }),
    );

    expect(plans.flat().join("\n")).toContain(
      "lead_teamId_createdAt_idx (teamId=? AND createdAt>? AND createdAt<?)",
    );
  });
});
