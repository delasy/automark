import { describe, expect, it } from "vitest";
import * as z from "zod";
import { derivedUuid } from "../../../src/lib/idempotency.js";

describe("derivedUuid", () => {
  it("derives the same uuid each time for the same scope and request id", () => {
    expect(derivedUuid("user:u_1", "req_1")).toBe(derivedUuid("user:u_1", "req_1"));
  });

  it("derives another uuid for the same request id under another scope", () => {
    expect(derivedUuid("signup:u_1", "req_1")).not.toBe(derivedUuid("user:u_1", "req_1"));
  });

  it("lays the uuid out as version 5", () => {
    expect(z.uuid({ version: "v5" }).safeParse(derivedUuid("scope", "req_1")).success).toBe(true);
  });
});
