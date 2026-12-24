import { describe, expect, it } from "vitest";
import { OauthClientRepository } from "../../src/repositories/oauth-client.repository.js";
import { seedUsers } from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();

const REGISTERED_AT = new Date("2026-01-01T12:00:00.000Z");
const JUST_BEFORE = new Date("2026-05-01T11:59:59.999Z");
const CUTOFF = new Date("2026-05-01T12:00:00.000Z");

async function seedClients(clients: Readonly<Record<string, Date>>): Promise<void> {
  await d1.client.oauthClient.createMany({
    data: Object.entries(clients).map(([id, updatedAt]) => ({
      id: `row_${id}`,
      clientId: id,
      createdAt: REGISTERED_AT,
      updatedAt,
      redirectUris: "[]",
    })),
  });
}

async function storedClientIds(): Promise<string[]> {
  const clients = await d1.client.oauthClient.findMany({ orderBy: { clientId: "asc" } });
  return clients.map(({ clientId }) => clientId);
}

describe("OauthClientRepository on D1", () => {
  it("deletes only clients without a consent that nothing touched since the given time", async () => {
    await seedUsers(d1.client, [{ id: "u_1" }]);
    await seedClients({
      agreed: REGISTERED_AT,
      touched_since: CUTOFF,
      unused: JUST_BEFORE,
    });
    await d1.client.oauthConsent.create({
      data: {
        id: "consent_1",
        userId: "u_1",
        clientId: "agreed",
        scopes: "[]",
        createdAt: REGISTERED_AT,
        updatedAt: REGISTERED_AT,
      },
    });
    const clients = new OauthClientRepository(d1.client);

    await expect(clients.deleteUnused(CUTOFF, 10)).resolves.toBe(1);
    await expect(storedClientIds()).resolves.toEqual(["agreed", "touched_since"]);
  });

  it("deletes up to the given limit, oldest first", async () => {
    await seedClients({ newer: JUST_BEFORE, oldest: REGISTERED_AT });
    const clients = new OauthClientRepository(d1.client);

    await expect(clients.deleteUnused(CUTOFF, 1)).resolves.toBe(1);
    await expect(storedClientIds()).resolves.toEqual(["newer"]);
    await expect(clients.deleteUnused(CUTOFF, 1)).resolves.toBe(1);
    await expect(clients.deleteUnused(CUTOFF, 1)).resolves.toBe(0);
  });
});
