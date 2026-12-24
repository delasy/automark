import { describe, expect, it } from "vitest";
import { RemovedPersonRepository } from "../../src/repositories/removed-person.repository.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();

describe("RemovedPersonRepository on D1", () => {
  it("remembers a hash once and finds it among many", async () => {
    const removed = new RemovedPersonRepository(d1.client);
    const others = Array.from({ length: 120 }, (_, index) => `hash_${String(index)}`);

    await removed.add("hash_removed");
    await removed.add("hash_removed");

    await expect(d1.client.removedPerson.count()).resolves.toBe(1);
    await expect(removed.findExisting([...others, "hash_removed"])).resolves.toEqual(
      new Set(["hash_removed"]),
    );
  });

  it("lists the hashes added since a date", async () => {
    const removed = new RemovedPersonRepository(d1.client);
    const since = new Date("2026-06-01T00:00:00.000Z");
    await d1.client.removedPerson.createMany({
      data: [
        { profileHash: "hash_before", createdAt: new Date(since.getTime() - 1) },
        { profileHash: "hash_since", createdAt: since },
      ],
    });
    await removed.add("hash_now");

    await expect(removed.listHashesSince(since)).resolves.toEqual(
      new Set(["hash_now", "hash_since"]),
    );
  });
});
