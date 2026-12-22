import { describe, expect, it } from "vitest";
import { BillingAddressRepository } from "../../src/repositories/billing-address.repository.js";
import { seedTeam } from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();
const addresses = (): BillingAddressRepository => new BillingAddressRepository(d1.client);

const ADDRESS = {
  name: "Automark Inc",
  country: "US",
  line1: "1 Market St",
  line2: "Suite 400",
  city: "San Francisco",
  state: "CA",
  postalCode: "94105",
};

describe("BillingAddressRepository on D1", () => {
  it("keeps one address per team, replacing every field on a second save", async () => {
    await seedTeam(d1.client, "t_1");
    await seedTeam(d1.client, "t_2");

    const created = await addresses().upsert("t_1", ADDRESS);
    const moved = { ...ADDRESS, line1: "2 Main St", line2: null, state: null, country: "GB" };
    const updated = await addresses().upsert("t_1", moved);

    expect(created).toMatchObject({ teamId: "t_1", ...ADDRESS });
    expect(updated).toMatchObject({ id: created.id, teamId: "t_1", ...moved });
    await expect(addresses().findByTeam("t_1")).resolves.toEqual(updated);
    await expect(addresses().findByTeam("t_2")).resolves.toBeNull();
    await expect(d1.client.billingAddress.count()).resolves.toBe(1);
  });
});
