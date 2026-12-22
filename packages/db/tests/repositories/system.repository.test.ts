import type { PrismaClient } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { SystemRepository } from "../../src/repositories/system.repository.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();

function replying(rows: unknown): PrismaClient {
  return new Proxy(d1.client, {
    get: (client, property) =>
      property === "$queryRaw" ? async () => rows : Reflect.get(client, property, client),
  });
}

describe("SystemRepository on D1", () => {
  it("reads the database clock to the millisecond", async () => {
    const before = Date.now();
    const now = await new SystemRepository(d1.client).now();
    const after = Date.now();

    expect(now.getTime()).toBeGreaterThanOrEqual(before);
    expect(now.getTime()).toBeLessThanOrEqual(after);
  });

  it.each([[[]], [[{ now: "2026-04-01" }]]])("refuses a clock reply of %j", async (rows) => {
    await expect(new SystemRepository(replying(rows)).now()).rejects.toThrow(
      "SystemRepository.now: unexpected clock result shape",
    );
  });
});
