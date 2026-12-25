import { describe, expect, it } from "vitest";
import { toggledChoice, withChoice } from "../../src/lib/choices";

const SIZES = ["small", "medium", "large"] as const;

describe("withChoice", () => {
  it("adds a choice in the order of the options", () => {
    expect(withChoice(SIZES, ["large"], "small")).toEqual(["small", "large"]);
  });

  it("changes nothing for a choice that is already there or that does not exist", () => {
    expect(withChoice(SIZES, ["large"], "large")).toEqual(["large"]);
    expect(withChoice(SIZES, ["large"], "huge")).toEqual(["large"]);
  });

  it("goes back to all once every option is chosen", () => {
    expect(withChoice(SIZES, ["small", "medium"], "large")).toEqual([]);
  });
});

describe("toggledChoice", () => {
  it("turns one choice on and off", () => {
    expect(toggledChoice(SIZES, [], "medium")).toEqual(["medium"]);
    expect(toggledChoice(SIZES, ["small", "medium"], "small")).toEqual(["medium"]);
    expect(toggledChoice(SIZES, ["medium"], "medium")).toEqual([]);
  });

  it("goes back to all once every option is on", () => {
    expect(toggledChoice(SIZES, ["small", "large"], "medium")).toEqual([]);
  });
});
