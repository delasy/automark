import { describe, expect, it } from "vitest";
import { makeCorsOriginCheck } from "../../../src/lib/cors.js";

describe("makeCorsOriginCheck", () => {
  it("does not reflect arbitrary origins when '*' is in the allowlist", () => {
    const check = makeCorsOriginCheck(["*"]);
    expect(check("http://anywhere.example")).toBeNull();
  });

  it("returns the origin when explicitly allowed", () => {
    const check = makeCorsOriginCheck(["http://allowed.example"]);
    expect(check("http://allowed.example")).toBe("http://allowed.example");
  });

  it("returns null when origin is not in the allowlist", () => {
    const check = makeCorsOriginCheck(["http://allowed.example"]);
    expect(check("http://other.example")).toBeNull();
  });

  it("ignores a '*' entry mixed with explicit origins", () => {
    const check = makeCorsOriginCheck(["http://allowed.example", "*"]);
    expect(check("http://allowed.example")).toBe("http://allowed.example");
    expect(check("http://anywhere.example")).toBeNull();
  });

  it("returns null when allowlist is empty", () => {
    const check = makeCorsOriginCheck([]);
    expect(check("http://any.example")).toBeNull();
  });
});
