import { describe, expect, it } from "vitest";
import { draftedFields } from "../../src/lib/profile-draft";

const HELD = {
  description: "We do invoices",
  industry: "",
  keyFeatures: ["Typed by hand"],
  socialProof: ["Used by 12 friends"],
};

describe("draftedFields", () => {
  it("replaces the four fields with the draft", () => {
    const draft = {
      description: "Reminds late payers for small studios.",
      industry: "Software",
      keyFeatures: ["Automatic reminders"],
      socialProof: ["500 studios"],
    };

    expect(draftedFields(HELD, { ...draft, fromWebsite: true })).toEqual(draft);
  });

  it("keeps a list the website says nothing about", () => {
    const draft = {
      description: "Reminds late payers for small studios.",
      industry: "Software",
      keyFeatures: [],
      socialProof: [],
    };

    expect(draftedFields(HELD, { ...draft, fromWebsite: true })).toEqual({
      ...draft,
      keyFeatures: HELD.keyFeatures,
      socialProof: HELD.socialProof,
    });
  });
});
