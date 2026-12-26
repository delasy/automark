// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { pushHref } from "../../src/lib/push-href";

describe("pushHref", () => {
  it("adds one entry to the history for each new address, and none for the current one", () => {
    const before = window.history.length;

    pushHref("/onboarding?step=goals");
    pushHref("/onboarding?step=goals");
    pushHref("/onboarding?step=titles");

    expect(window.history.length).toBe(before + 2);
    expect(window.location.search).toBe("?step=titles");
  });
});
