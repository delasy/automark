import { describe, expect, it } from "vitest";
import { PaddleAddressRepository } from "../../src/repositories/paddle-address.repository.js";
import { seedOrganization, seedUser } from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();
const mappings = (): PaddleAddressRepository => new PaddleAddressRepository(d1.client);

describe("PaddleAddressRepository on D1", () => {
  it("keeps one Paddle address per user and organization, replacing it on a second set", async () => {
    for (const id of ["u_1", "u_2"]) {
      await seedUser(d1.client, id);
    }
    for (const id of ["t_1", "t_2"]) {
      await seedOrganization(d1.client, id);
    }

    const first = await mappings().set("u_1", "t_1", "add_1");
    const other = await mappings().set("u_1", "t_2", "add_2");
    const replaced = await mappings().set("u_1", "t_1", "add_3");

    expect(replaced).toMatchObject({ id: first.id, userId: "u_1", organizationId: "t_1" });
    expect(replaced.paddleAddressId).toBe("add_3");
    await expect(mappings().findByUserAndOrganization("u_1", "t_1")).resolves.toEqual(replaced);
    await expect(mappings().findByUserAndOrganization("u_1", "t_2")).resolves.toEqual(other);
    await expect(mappings().findByUserAndOrganization("u_2", "t_1")).resolves.toBeNull();
  });
});
