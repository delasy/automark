import type { KeywordSuggestionsDto } from "@huglead/shared/dtos";
import { describe, expect, it } from "vitest";
import {
  canSuggestKeywords,
  keywordIdeasOutcome,
  openSuggestions,
  type KeywordIdeasOutcome,
} from "../../src/lib/keyword-ideas";
import { productFixture } from "../support/product-fixture";

const PRODUCT = productFixture({ keywordSuggestions: ["Cafe logo", "shop sign"] });

describe("keywordIdeasOutcome", () => {
  it.each<[KeywordSuggestionsDto | undefined, KeywordIdeasOutcome]>([
    [{ added: 2, product: PRODUCT, status: "found" }, "added"],
    [{ added: 0, product: PRODUCT, status: "found" }, "none"],
    [{ reason: "limit_reached", status: "refused" }, "limit_reached"],
    [{ reason: "not_allowed", status: "refused" }, "not_allowed"],
    [{ reason: "not_ready", status: "refused" }, "failed"],
    [{ reason: "unavailable", status: "refused" }, "failed"],
    [undefined, "failed"],
  ])("reads the answer %j", (answer, outcome) => {
    expect(keywordIdeasOutcome(answer)).toBe(outcome);
  });
});

describe("canSuggestKeywords", () => {
  it("asks for a written customer during onboarding, and only for a running product after it", () => {
    const written = { idealCustomer: "Cafes", offer: "Logos" };

    expect(canSuggestKeywords(null)).toBe(false);
    expect(canSuggestKeywords(productFixture({ status: "ready" }))).toBe(false);
    expect(canSuggestKeywords({ ...PRODUCT, ...written, status: "ready" })).toBe(true);
    expect(canSuggestKeywords(productFixture({ onboardingStep: null, status: "ready" }))).toBe(
      true,
    );
    expect(
      canSuggestKeywords(productFixture({ onboardingStep: null, status: "needs_description" })),
    ).toBe(false);
  });
});

describe("openSuggestions", () => {
  it("leaves out what is chosen, and offers it again once it is removed", () => {
    expect(openSuggestions(PRODUCT, ["cafe LOGO"])).toEqual(["shop sign"]);
    expect(openSuggestions(PRODUCT, [])).toEqual(["Cafe logo", "shop sign"]);
    expect(openSuggestions(null, [])).toEqual([]);
  });
});
