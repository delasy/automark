import { describe, expect, it } from "vitest";
import { connectPrompt } from "../../src/lib/connect-prompt";

const paid = {
  isOnlyOne: true,
  name: "Kilnhouse",
  onboardingRequired: false,
  website: "https://www.kilnhouse.example",
};
const unpaid = { ...paid, onboardingRequired: true };

describe("connectPrompt", () => {
  it("asks for leads once the organization is set up, and says whose when there are several", () => {
    expect(connectPrompt(paid)).toBe("Show me today's leads from Huglead.");
    expect(connectPrompt({ ...paid, isOnlyOne: false })).toBe(
      "Show me today's leads for Kilnhouse from Huglead.",
    );
  });

  it("asks to set up the organization's own website before that", () => {
    expect(connectPrompt(unpaid)).toBe("Set up Huglead for kilnhouse.example.");
    expect(connectPrompt({ ...unpaid, website: null })).toBe("Set up Huglead for my company.");
  });
});
