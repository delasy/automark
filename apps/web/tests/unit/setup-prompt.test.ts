import { describe, expect, it } from "vitest";
import { setupPrompt } from "../../src/lib/setup-prompt";

describe("setupPrompt", () => {
  it("is one sentence that points an agent at the public guide", () => {
    expect(setupPrompt()).toBe(
      "Set up Huglead for me: read https://huglead.com/setup.md and follow it.",
    );
  });

  it("names the organization when there is more than one to choose from", () => {
    expect(setupPrompt({ name: "Fern & Co", slug: "fern-and-co" })).toBe(
      "Set up Fern & Co (fern-and-co) on Huglead for me: read https://huglead.com/setup.md and follow it.",
    );
  });
});
