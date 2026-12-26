import { describe, expect, it } from "vitest";
import { isOnDomain } from "../../src/utils/host-name.util.js";

describe("isOnDomain", () => {
  it.each([
    ["acme.com", true],
    ["app.acme.com", true],
    ["notacme.com", false],
    ["acme.com.example", false],
    ["com", false],
  ])("tells whether %s is on acme.com: %s", (hostname, expected) => {
    expect(isOnDomain(hostname, "acme.com")).toBe(expected);
  });
});
