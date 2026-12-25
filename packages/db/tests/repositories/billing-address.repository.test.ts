import { describe, expect, it } from "vitest";
import { BillingAddressRepository } from "../../src/repositories/billing-address.repository.js";
import { seedOrganization } from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();
const addresses = (): BillingAddressRepository => new BillingAddressRepository(d1.client);

const ADDRESS = {
  name: "Huglead Inc",
  country: "US",
  line1: "1 Market St",
  line2: "Suite 400",
  city: "San Francisco",
  state: "CA",
  postalCode: "94105",
};

describe("BillingAddressRepository on D1", () => {
  it("keeps one address per organization, replacing every field on a second save", async () => {
    await seedOrganization(d1.client, "t_1");
    await seedOrganization(d1.client, "t_2");

    const created = await addresses().upsert("t_1", ADDRESS);
    const moved = { ...ADDRESS, line1: "2 Main St", line2: null, state: null, country: "GB" };
    const updated = await addresses().upsert("t_1", moved);

    expect(created).toMatchObject({ organizationId: "t_1", ...ADDRESS });
    expect(updated).toMatchObject({ id: created.id, organizationId: "t_1", ...moved });
    await expect(addresses().findByOrganization("t_1")).resolves.toEqual(updated);
    await expect(addresses().findByOrganization("t_2")).resolves.toBeNull();
    await expect(d1.client.billingAddress.count()).resolves.toBe(1);
  });
});
