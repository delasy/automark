import { describe, expect, it } from "vitest";
import { LeadEventRepository } from "../../src/repositories/lead-event.repository.js";
import { seedLead, seedOrganization, seedProduct } from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();

const OWNER = { organizationId: "t_1", productId: "p_1" };

describe("LeadEventRepository on D1", () => {
  it("lists what happened to one lead, oldest first", async () => {
    await seedOrganization(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1");
    await seedLead(d1.client, "l_1", OWNER);
    await seedLead(d1.client, "l_2", OWNER);
    const events = new LeadEventRepository(d1.client);
    const later = new Date("2026-06-02T00:00:00.000Z");
    const earlier = new Date("2026-06-01T00:00:00.000Z");

    await events.append({
      organizationId: "t_1",
      leadId: "l_1",
      type: "note",
      note: "Met at a fair",
      createdAt: later,
    });
    await events.append({
      organizationId: "t_1",
      leadId: "l_1",
      type: "created",
      createdAt: earlier,
    });
    await events.append({ organizationId: "t_1", leadId: "l_2", type: "created" });

    await expect(events.listByLeadId("l_1")).resolves.toMatchObject([
      { type: "created", note: null, createdAt: earlier },
      { type: "note", note: "Met at a fair", createdAt: later },
    ]);

    const [created] = await events.listByLeadId("l_1");
    await events.deleteById(created?.id ?? "");

    await expect(events.listByLeadId("l_1")).resolves.toMatchObject([{ type: "note" }]);
    await expect(events.listByLeadId("l_2")).resolves.toHaveLength(1);
  });
});
