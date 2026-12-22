import { describe, expect, it } from "vitest";
import { TeamMemberRepository } from "../../src/repositories/team-member.repository.js";
import { seedMember, seedTeam, seedUser } from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();

function members(): TeamMemberRepository {
  return new TeamMemberRepository(d1.client);
}

async function seedUsers(...ids: string[]): Promise<void> {
  for (const id of ids) {
    await seedUser(d1.client, id);
  }
}

async function memberIds(teamId: string): Promise<string[]> {
  const rows = await d1.client.teamMember.findMany({ where: { teamId }, select: { userId: true } });
  return rows.map((row) => row.userId).toSorted();
}

describe("TeamMemberRepository.createWithinLimit on D1", () => {
  it("adds members until the seat cap, keeps an existing member, and ignores the cap when unlimited", async () => {
    await seedTeam(d1.client, "t_1");
    await seedUsers("u_a", "u_b", "u_c");
    await seedMember(d1.client, "t_1", "u_a", "owner");

    const added = await members().createWithinLimit(
      { id: "m_b", teamId: "t_1", userId: "u_b", role: "member" },
      2,
    );
    const overCap = await members().createWithinLimit(
      { id: "m_c", teamId: "t_1", userId: "u_c", role: "member" },
      2,
    );
    const again = await members().createWithinLimit(
      { id: "m_b2", teamId: "t_1", userId: "u_b", role: "admin" },
      2,
    );
    const unlimited = await members().createWithinLimit(
      { id: "m_c", teamId: "t_1", userId: "u_c", role: "member" },
      null,
    );

    expect(added).toMatchObject({ id: "m_b", role: "member" });
    expect(overCap).toBeNull();
    expect(again).toMatchObject({ id: "m_b", role: "member" });
    expect(unlimited).toMatchObject({ id: "m_c" });
    await expect(memberIds("t_1")).resolves.toEqual(["u_a", "u_b", "u_c"]);
  });

  it("lets only the joins under the cap through when they race", async () => {
    await seedTeam(d1.client, "t_1");
    const joiners = ["u_1", "u_2", "u_3", "u_4", "u_5"];
    await seedUsers("u_owner", ...joiners);
    await seedMember(d1.client, "t_1", "u_owner", "owner");

    const results = await Promise.all(
      joiners.map(async (userId) =>
        members().createWithinLimit(
          { id: `m_${userId}`, teamId: "t_1", userId, role: "member" },
          3,
        ),
      ),
    );

    expect(results.filter((member) => member !== null)).toHaveLength(2);
    await expect(members().countForTeam("t_1")).resolves.toBe(3);
  });
});

describe("TeamMemberRepository on D1", () => {
  it("creates, lists oldest first with the user, changes a role and removes members", async () => {
    await seedTeam(d1.client, "t_1");
    await seedTeam(d1.client, "t_2");
    await seedUser(d1.client, "u_old", { name: "Old", image: "https://example.com/old.png" });
    await seedUsers("u_new", "u_elsewhere");
    await members().create({
      teamId: "t_1",
      userId: "u_old",
      role: "owner",
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    });
    await members().create({
      teamId: "t_1",
      userId: "u_new",
      role: "member",
      createdAt: new Date("2026-02-01T00:00:00.000Z"),
    });
    await seedMember(d1.client, "t_2", "u_elsewhere");

    const listed = await members().listForTeam("t_1");
    expect(listed.map((member) => [member.userId, member.user])).toEqual([
      [
        "u_old",
        {
          id: "u_old",
          name: "Old",
          email: "u_old@example.com",
          image: "https://example.com/old.png",
        },
      ],
      ["u_new", { id: "u_new", name: "u_new", email: "u_new@example.com", image: null }],
    ]);

    await expect(members().updateRole("t_1", "u_new", "admin")).resolves.toMatchObject({
      role: "admin",
    });
    await expect(members().findByTeamAndUser("t_1", "u_new")).resolves.toMatchObject({
      role: "admin",
    });

    await members().deleteByTeamAndUser("t_1", "u_new");
    await expect(members().findByTeamAndUser("t_1", "u_new")).resolves.toBeNull();

    await members().deleteByTeam("t_1");
    await expect(members().countForTeam("t_1")).resolves.toBe(0);
    await expect(members().countForTeam("t_2")).resolves.toBe(1);
  });

  it("finds a team's owner, by itself or through the owner's Paddle customer", async () => {
    await seedTeam(d1.client, "t_1");
    await seedTeam(d1.client, "t_empty");
    await seedUser(d1.client, "u_owner", { paddleCustomerId: "ctm_owner" });
    await seedUser(d1.client, "u_admin", { paddleCustomerId: "ctm_admin" });
    await seedMember(d1.client, "t_1", "u_owner", "owner");
    await seedMember(d1.client, "t_1", "u_admin", "admin");

    await expect(members().findOwnerWithUser("t_1")).resolves.toMatchObject({
      userId: "u_owner",
      user: { id: "u_owner", name: "u_owner", email: "u_owner@example.com", image: null },
    });
    await expect(members().findOwnerWithUser("t_empty")).resolves.toBeNull();
    await expect(members().findOwnerByPaddleCustomerId("t_1", "ctm_owner")).resolves.toMatchObject({
      userId: "u_owner",
      role: "owner",
    });
    await expect(members().findOwnerByPaddleCustomerId("t_1", "ctm_admin")).resolves.toBeNull();
  });

  it("lists the teams whose owner still has the trial, across bind-parameter chunks", async () => {
    const teamIds = Array.from({ length: 90 }, (_, index) => `t_${String(index)}`);
    await d1.client.team.createMany({
      data: teamIds.map((id) => ({ id, name: id, slug: id.replaceAll("_", "-") })),
    });
    await seedUser(d1.client, "u_fresh");
    await seedUser(d1.client, "u_used", { trialUsedAt: new Date("2026-04-01T00:00:00.000Z") });
    await seedMember(d1.client, "t_0", "u_fresh", "owner");
    await seedMember(d1.client, "t_89", "u_fresh", "owner");
    await seedMember(d1.client, "t_1", "u_used", "owner");
    await seedMember(d1.client, "t_2", "u_fresh", "admin");

    const eligible = await members().findTrialEligibleTeamIds(teamIds);

    expect([...eligible].toSorted()).toEqual(["t_0", "t_89"]);
    await expect(members().findTrialEligibleTeamIds([])).resolves.toEqual(new Set());
  });
});
