import type { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { OrganizationInviteRepository } from "../../src/repositories/organization-invite.repository.js";
import { seedOrganization, seedUser } from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();

const SENT_AT = new Date("2026-03-01T10:00:00.000Z");
const OPEN_UNTIL = new Date("2099-01-01T00:00:00.000Z");
const EXPIRED_AT = new Date("2000-01-01T00:00:00.000Z");
const ACCEPTED_AT = new Date("2026-03-02T10:00:00.000Z");

async function seedInviters(): Promise<void> {
  await seedUser(d1.client, "u_ada", { name: "Ada" });
  await seedOrganization(d1.client, "t_1", { name: "Huglead" });
  await seedOrganization(d1.client, "t_2", { name: "Other" });
}

function invite(
  id: string,
  data: Partial<Prisma.OrganizationInviteUncheckedCreateInput> = {},
): Prisma.OrganizationInviteUncheckedCreateInput {
  return {
    id,
    organizationId: "t_1",
    email: `${id}@example.com`,
    role: "member",
    token: `token_${id}`,
    invitedById: "u_ada",
    lastSentAt: SENT_AT,
    expiresAt: OPEN_UNTIL,
    ...data,
  };
}

async function seedInvites(
  ...rows: Prisma.OrganizationInviteUncheckedCreateInput[]
): Promise<void> {
  for (const row of rows) {
    await d1.client.organizationInvite.create({ data: row });
  }
}

describe("OrganizationInviteRepository on D1", () => {
  it("creates, reads with the inviter and organization, updates and deletes an invite", async () => {
    await seedInviters();
    const invites = new OrganizationInviteRepository(d1.client);

    const created = await invites.create(invite("i_1", { role: "admin" }));
    expect(await invites.findById("i_1")).toEqual(created);
    expect(await invites.findByIdWithInviterAndOrganization("i_1")).toEqual({
      ...created,
      invitedBy: { id: "u_ada", name: "Ada" },
      organization: { name: "Huglead" },
    });
    expect(await invites.findByToken("token_i_1")).toEqual({
      ...created,
      invitedBy: { name: "Ada" },
      organization: { name: "Huglead" },
    });

    expect(await invites.update("i_1", { role: "member" })).toMatchObject({ role: "member" });

    await invites.deleteById("i_1");
    expect(await invites.findById("i_1")).toBeNull();
    expect(await invites.findByIdWithInviterAndOrganization("i_1")).toBeNull();
    expect(await invites.findByToken("token_i_1")).toBeNull();
  });

  it("counts and finds only invites still open to acceptance", async () => {
    await seedInviters();
    await seedInvites(
      invite("i_open", { email: "open@example.com" }),
      invite("i_other", { email: "other@example.com" }),
      invite("i_expired", { email: "expired@example.com", expiresAt: EXPIRED_AT }),
      invite("i_accepted", { email: "done@example.com", acceptedAt: ACCEPTED_AT }),
      invite("i_organization2", { organizationId: "t_2", email: "open@example.com" }),
    );
    const invites = new OrganizationInviteRepository(d1.client);

    expect(await invites.countUnexpiredPendingForOrganization("t_1")).toBe(2);
    expect(await invites.countOtherUnexpiredPendingForOrganization("t_1", "open@example.com")).toBe(
      1,
    );
    expect(await invites.hasUnexpiredPendingForEmail("other@example.com")).toBe(true);
    expect(await invites.hasUnexpiredPendingForEmail("expired@example.com")).toBe(false);
    expect(await invites.hasUnexpiredPendingForEmail("done@example.com")).toBe(false);
    expect(
      await invites.findPendingByOrganizationAndEmail("t_1", "expired@example.com"),
    ).toMatchObject({
      id: "i_expired",
    });
    expect(await invites.findPendingByOrganizationAndEmail("t_1", "done@example.com")).toBeNull();
  });

  it("lists an organization's pending invites newest first with the inviter", async () => {
    await seedInviters();
    await seedInvites(
      invite("i_old", { createdAt: new Date("2026-03-01T00:00:00.000Z") }),
      invite("i_new", { createdAt: new Date("2026-03-03T00:00:00.000Z") }),
      invite("i_accepted", { acceptedAt: ACCEPTED_AT }),
      invite("i_organization2", { organizationId: "t_2" }),
    );

    const pending = await new OrganizationInviteRepository(d1.client).listPendingForOrganization(
      "t_1",
    );

    expect(pending.map((row) => [row.id, row.invitedBy])).toEqual([
      ["i_new", { id: "u_ada", name: "Ada" }],
      ["i_old", { id: "u_ada", name: "Ada" }],
    ]);
  });

  it("claims a resend once per cooldown, only for a pending invite of the organization", async () => {
    await seedInviters();
    await seedInvites(invite("i_1"), invite("i_accepted", { acceptedAt: ACCEPTED_AT }));
    const invites = new OrganizationInviteRepository(d1.client);
    const resentAt = new Date("2026-03-01T11:00:00.000Z");
    const cutoff = new Date("2026-03-01T10:30:00.000Z");

    expect(await invites.claimResend("i_1", "t_2", cutoff, { lastSentAt: resentAt })).toBe(false);
    expect(await invites.claimResend("i_1", "t_1", SENT_AT, { lastSentAt: resentAt })).toBe(true);
    expect(await invites.claimResend("i_1", "t_1", cutoff, { lastSentAt: resentAt })).toBe(false);
    expect(await invites.claimResend("i_accepted", "t_1", cutoff, {})).toBe(false);
    expect(await invites.findById("i_1")).toMatchObject({ lastSentAt: resentAt });
  });

  it("undoes a failed send only while the invite still carries that send's stamp", async () => {
    await seedInviters();
    const failedAt = new Date("2026-03-01T11:00:00.000Z");
    const laterAt = new Date("2026-03-01T11:00:01.000Z");
    await seedInvites(
      invite("i_new", { lastSentAt: failedAt }),
      invite("i_resent", { lastSentAt: failedAt, expiresAt: EXPIRED_AT }),
      invite("i_sent_again", { lastSentAt: laterAt }),
      invite("i_accepted", { lastSentAt: failedAt, acceptedAt: ACCEPTED_AT }),
    );
    const invites = new OrganizationInviteRepository(d1.client);
    const overwritten = { role: "admin" as const, expiresAt: OPEN_UNTIL, lastSentAt: SENT_AT };

    await invites.deleteUnsent("i_new", failedAt);
    await invites.restoreUnsent("i_resent", failedAt, overwritten);
    await invites.deleteUnsent("i_sent_again", failedAt);
    await invites.restoreUnsent("i_sent_again", failedAt, overwritten);
    await invites.deleteUnsent("i_accepted", failedAt);

    expect(await invites.findById("i_new")).toBeNull();
    expect(await invites.findById("i_resent")).toMatchObject(overwritten);
    expect(await invites.findById("i_sent_again")).toMatchObject({
      role: "member",
      lastSentAt: laterAt,
    });
    expect(await invites.findById("i_accepted")).toMatchObject({ acceptedAt: ACCEPTED_AT });
  });
});
