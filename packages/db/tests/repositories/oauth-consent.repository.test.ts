import { describe, expect, it } from "vitest";
import { OauthConsentRepository } from "../../src/repositories/oauth-consent.repository.js";
import { seedUsers } from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();

const AGREED_AT = new Date("2026-05-01T12:00:00.000Z");
const UPDATED_AT = new Date("2026-05-02T12:00:00.000Z");
const JUST_AFTER = new Date("2026-05-01T12:00:00.001Z");

describe("OauthConsentRepository on D1", () => {
  it("finds only what this person agreed to for this assistant before the given time", async () => {
    await seedUsers(d1.client, [{ id: "u_1" }, { id: "u_2" }]);
    await d1.client.oauthClient.createMany({
      data: ["c_1", "c_2"].map((id) => ({ id, clientId: id, redirectUris: "[]" })),
    });
    await d1.client.oauthConsent.create({
      data: {
        id: "consent_1",
        userId: "u_1",
        clientId: "c_1",
        scopes: "[]",
        createdAt: AGREED_AT,
        updatedAt: UPDATED_AT,
      },
    });
    const consents = new OauthConsentRepository(d1.client);

    await expect(consents.existsFromBefore("u_1", "c_1", JUST_AFTER)).resolves.toBe(true);
    await expect(consents.existsFromBefore("u_1", "c_1", AGREED_AT)).resolves.toBe(false);
    await expect(consents.existsFromBefore("u_2", "c_1", JUST_AFTER)).resolves.toBe(false);
    await expect(consents.existsFromBefore("u_1", "c_2", JUST_AFTER)).resolves.toBe(false);
  });
});
