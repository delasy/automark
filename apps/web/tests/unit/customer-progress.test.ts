import type { ProductAnalysisDto } from "@huglead/shared/dtos";
import { describe, expect, it } from "vitest";
import { customerLines, customerProblemOf } from "../../src/lib/customer-progress";

type Written = NonNullable<Parameters<typeof customerLines>[0]>;

const NOTHING: Written = { idealCustomer: "", keywordSuggestions: [], offer: "", targetTitles: [] };
const DESCRIBED: Written = {
  ...NOTHING,
  idealCustomer: "Owners of small cafes",
  offer: "Logos in a week",
};

function states(product: Written | null) {
  return customerLines(product).map(({ state }) => state);
}

describe("customerLines", () => {
  it("names what is being worked out, in order", () => {
    expect(customerLines(null).map(({ label }) => label)).toEqual([
      "Reading your company profile",
      "Choosing job titles and companies",
      "Finding keywords and who to skip",
    ]);
  });

  it.each<[string, Written | null, string[]]>([
    ["nothing is loaded", null, ["active", "waiting", "waiting"]],
    ["nothing is stored", NOTHING, ["active", "waiting", "waiting"]],
    ["only the offer is stored", { ...NOTHING, offer: "Logos" }, ["active", "waiting", "waiting"]],
    ["the profile is read", DESCRIBED, ["done", "active", "active"]],
    [
      "the titles come first",
      { ...DESCRIBED, targetTitles: ["Owner"] },
      ["done", "done", "active"],
    ],
    [
      "the keywords come first",
      { ...DESCRIBED, keywordSuggestions: ["cafe logo"] },
      ["done", "active", "done"],
    ],
    [
      "all is stored",
      { ...DESCRIBED, keywordSuggestions: ["cafe logo"], targetTitles: ["Owner"] },
      ["done", "done", "done"],
    ],
  ])("ticks what is stored when %s", (_case, product, expected) => {
    expect(states(product)).toEqual(expected);
  });

  it("starts over after a changed description, although earlier choices are still stored", () => {
    const secondRun = { ...NOTHING, keywordSuggestions: ["cafe logo"], targetTitles: ["Owner"] };

    expect(states(secondRun)).toEqual(["active", "waiting", "waiting"]);
  });
});

describe("customerProblemOf", () => {
  it.each<[ProductAnalysisDto | undefined, string]>([
    [undefined, "failed"],
    [{ reason: "limit_reached", status: "refused" }, "limit_reached"],
    [{ reason: "not_allowed", status: "refused" }, "not_allowed"],
    [{ reason: "not_ready", status: "refused" }, "failed"],
  ])("reads %j as %s", (answer, problem) => {
    expect(customerProblemOf(answer)).toBe(problem);
  });
});
