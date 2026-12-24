import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import {
  chunkBoundParameters,
  collectChunked,
  countChunked,
  D1_MAX_BOUND_PARAMETERS,
  D1DateSchema,
  decodeStringList,
} from "../src/d1-columns.js";
import { seedUser } from "./helpers/d1-fixtures.js";
import { quietly } from "./helpers/quietly.js";
import { useScratchPrisma } from "./helpers/scratch-d1.js";

const d1 = useScratchPrisma();

const PARAMETER_BUDGET = 80;

describe("D1DateSchema", () => {
  it("reads a raw D1 timestamp back as the date Prisma wrote", async () => {
    const createdAt = new Date("2026-08-28T09:30:00.123Z");
    await seedUser(d1.client, "u_raw", { createdAt });

    const rows = await d1.client.$queryRawUnsafe<{ createdAt: unknown }[]>(
      `SELECT "createdAt" FROM "user"`,
    );

    expect(D1DateSchema.parse(rows[0]?.createdAt)).toEqual(createdAt);
  });

  it("rejects a value that is not a timestamp", () => {
    expect(D1DateSchema.safeParse("not a date").success).toBe(false);
  });
});

describe("decodeStringList", () => {
  it("names the column whose value is not a list of strings, without repeating the value", () => {
    const decode = () => decodeStringList("product.painPoints", ["slow", { secret: "s3cret" }]);

    expect(decode).toThrow("product.painPoints");
    expect(decode).not.toThrow("s3cret");
  });
});

describe("chunkBoundParameters", () => {
  it("returns no chunks at all for an empty list, so no query is run", () => {
    expect(chunkBoundParameters([])).toEqual([]);
  });

  it("keeps the values in order in equal chunks that fit the parameter budget", () => {
    fc.assert(
      fc.property(
        fc.array(fc.nat(), { maxLength: 400 }),
        fc.integer({ min: 1, max: 120 }),
        (values, parametersPerValue) => {
          const chunks = chunkBoundParameters(values, parametersPerValue);
          const size = chunks[0]?.length ?? 0;

          expect(chunks.flat()).toEqual(values);
          expect(chunks.slice(0, -1).every((chunk) => chunk.length === size)).toBe(true);
          expect(chunks.every((chunk) => chunk.length > 0)).toBe(true);
          expect(
            chunks.every(
              (chunk) =>
                chunk.length === 1 || chunk.length * parametersPerValue <= PARAMETER_BUDGET,
            ),
          ).toBe(true);
        },
      ),
    );
  });

  it("stays under the bound-parameter limit D1 really enforces", async () => {
    const sumOf = (count: number): string =>
      `SELECT json_array_length(json_array(${Array.from({ length: count }, () => "?").join(", ")})) AS total`;
    const ones = (count: number): number[] => Array.from({ length: count }, () => 1);

    await expect(
      d1.client.$queryRawUnsafe(sumOf(D1_MAX_BOUND_PARAMETERS), ...ones(D1_MAX_BOUND_PARAMETERS)),
    ).resolves.toEqual([{ total: D1_MAX_BOUND_PARAMETERS }]);
    await expect(
      quietly(() =>
        d1.client.$queryRawUnsafe(
          sumOf(D1_MAX_BOUND_PARAMETERS + 1),
          ...ones(D1_MAX_BOUND_PARAMETERS + 1),
        ),
      ),
    ).rejects.toThrow(/too many SQL variables/i);
  });
});

describe("collectChunked", () => {
  it("reads every row of a list longer than one chunk from D1, in chunk order", async () => {
    const ids = Array.from({ length: 180 }, (_, index) => `u_${String(index).padStart(3, "0")}`);
    await d1.client.user.createMany({
      data: ids.map((id) => ({ id, name: id, email: `${id}@example.com` })),
    });

    const rows = await collectChunked(ids, (chunk) =>
      d1.client.user.findMany({
        where: { id: { in: chunk } },
        select: { id: true },
        orderBy: { id: "asc" },
      }),
    );
    expect(rows.map((row) => row.id)).toEqual(ids);
  });

  it("runs no query at all for an empty list", async () => {
    const run = vi.fn(async () => [{ value: 1 }]);

    await expect(collectChunked([], run)).resolves.toEqual([]);
    expect(run).not.toHaveBeenCalled();
  });
});

describe("countChunked", () => {
  it("adds up what every chunk within the parameter budget reports", async () => {
    const sizes: number[] = [];
    const values = Array.from({ length: 45 }, (_, index) => index);

    const total = await countChunked(
      values,
      async (chunk) => {
        sizes.push(chunk.length);
        return chunk.length;
      },
      4,
    );

    expect(total).toBe(45);
    expect(sizes).toEqual([20, 20, 5]);
  });
});
