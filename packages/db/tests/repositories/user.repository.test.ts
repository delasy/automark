import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { UserRepository } from "../../src/repositories/user.repository.js";
import { seedTeam, seedUser, seedUsers } from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();

const PROPERTY_TIMEOUT_MS = 60_000;
const TRIAL_STARTED_AT = new Date("2026-05-01T00:00:00.000Z");
const LATER_TRIAL_AT = new Date("2026-06-01T00:00:00.000Z");
const DELETED_AT = new Date("2026-04-01T00:00:00.000Z");
function users(): UserRepository {
  return new UserRepository(d1.client);
}

describe("UserRepository on D1", () => {
  it("reads a user by id or email and writes the image, Paddle customer and last team", async () => {
    await seedUser(d1.client, "u_1", { image: "https://example.com/old.png" });
    await seedTeam(d1.client, "t_1");

    await expect(users().findById("u_1")).resolves.toMatchObject({ email: "u_1@example.com" });
    await expect(users().findByEmail("u_1@example.com")).resolves.toMatchObject({ id: "u_1" });
    await expect(users().findById("u_none")).resolves.toBeNull();
    await expect(users().findByEmail("U_1@example.com")).resolves.toBeNull();

    await users().updateImage("u_1", null);
    await users().setPaddleCustomerId("u_1", "ctm_1");
    await users().updateLastTeam("u_1", "t_1");
    await expect(users().findById("u_1")).resolves.toMatchObject({
      image: null,
      paddleCustomerId: "ctm_1",
      lastTeamId: "t_1",
    });

    await users().updateImage("u_1", "https://example.com/new.png");
    await users().updateLastTeam("u_1", null);
    await expect(users().findById("u_1")).resolves.toMatchObject({
      image: "https://example.com/new.png",
      lastTeamId: null,
    });
  });

  it(
    "leaves the same last team as the connect or disconnect update it replaced, for any sequence of teams",
    async () => {
      await seedTeam(d1.client, "t_live");
      await seedTeam(d1.client, "t_deleted", { deletedAt: DELETED_AT });
      let run = 0;

      await fc.assert(
        fc.asyncProperty(
          fc.array(fc.constantFrom("t_live", "t_deleted", null), { minLength: 1, maxLength: 5 }),
          async (steps) => {
            run += 1;
            const viaRepository = `u_last${String(run)}`;
            const viaConnect = `u_connect${String(run)}`;
            await seedUsers(d1.client, [{ id: viaRepository }, { id: viaConnect }]);

            for (const teamId of steps) {
              await users().updateLastTeam(viaRepository, teamId);
              await d1.client.user.update({
                where: { id: viaConnect },
                data: {
                  lastTeam: teamId === null ? { disconnect: true } : { connect: { id: teamId } },
                },
              });

              const [updated, connected] = await Promise.all([
                users().findById(viaRepository),
                users().findById(viaConnect),
              ]);
              expect(updated?.lastTeamId).toBe(connected?.lastTeamId);
            }
          },
        ),
        { numRuns: 15 },
      );
    },
    PROPERTY_TIMEOUT_MS,
  );

  it("refuses a last team that doesn't exist, keeping the one set before", async () => {
    await seedUser(d1.client, "u_1");
    await seedTeam(d1.client, "t_1");
    await users().updateLastTeam("u_1", "t_1");

    await expect(users().updateLastTeam("u_1", "t_missing")).rejects.toMatchObject({
      code: "P2003",
    });
    await expect(users().findById("u_1")).resolves.toMatchObject({ lastTeamId: "t_1" });
  });

  it("sets the last team in one statement", async () => {
    await seedUser(d1.client, "u_1");
    await seedTeam(d1.client, "t_1");
    d1.resetStatements();

    await users().updateLastTeam("u_1", "t_1");

    expect(d1.statements).toHaveLength(1);
  });

  it("sets one user's email verification flag either way, leaving other users alone", async () => {
    await seedUser(d1.client, "u_1", { emailVerified: true });
    await seedUser(d1.client, "u_2", { emailVerified: true });

    await expect(users().setEmailVerified("u_1", false)).resolves.toMatchObject({
      id: "u_1",
      emailVerified: false,
    });
    await expect(users().findById("u_1")).resolves.toMatchObject({ emailVerified: false });
    await expect(users().findById("u_2")).resolves.toMatchObject({ emailVerified: true });

    await users().setEmailVerified("u_1", true);
    await expect(users().findById("u_1")).resolves.toMatchObject({ emailVerified: true });
  });

  it("records a trial once, accepting a redelivery of the same trial, and spots an earlier one", async () => {
    await seedUser(d1.client, "u_1");
    await seedUser(d1.client, "u_fresh");

    await expect(users().markTrialUsed("u_1", TRIAL_STARTED_AT)).resolves.toBe(true);
    await expect(users().markTrialUsed("u_1", TRIAL_STARTED_AT)).resolves.toBe(true);
    await expect(users().markTrialUsed("u_1", LATER_TRIAL_AT)).resolves.toBe(false);
    await expect(users().findById("u_1")).resolves.toMatchObject({ trialUsedAt: TRIAL_STARTED_AT });

    await expect(users().usedTrialBefore("u_1", LATER_TRIAL_AT)).resolves.toBe(true);
    await expect(users().usedTrialBefore("u_1", TRIAL_STARTED_AT)).resolves.toBe(false);
    await expect(users().usedTrialBefore("u_fresh", LATER_TRIAL_AT)).resolves.toBe(false);
  });
});
