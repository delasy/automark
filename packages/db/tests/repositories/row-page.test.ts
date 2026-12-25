import { describe, expect, it } from "vitest";
import * as z from "zod";
import { parseRawRows } from "../../src/repositories/row-page.js";

const RowSchema = z.object({ id: z.string(), count: z.number() });

describe("parseRawRows", () => {
  it("returns the raw rows parsed by the schema", () => {
    expect(
      parseRawRows("OrganizationRepository.listForUser", RowSchema, [
        { id: "a", count: 1 },
        { id: "b", count: 2 },
      ]),
    ).toEqual([
      { id: "a", count: 1 },
      { id: "b", count: 2 },
    ]);
  });

  it("names the query whose rows do not match the schema", () => {
    expect(() =>
      parseRawRows("OrganizationRepository.listForUser", RowSchema, [{ id: "a", count: "1" }]),
    ).toThrow("OrganizationRepository.listForUser returned unexpected rows");
  });
});
