import { describe, expect, it } from "vitest";
import { draftedFields, profileDraftNote } from "../../src/lib/profile-draft";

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

describe("profileDraftNote", () => {
  const state = { host: "acme.example", isUnread: false, isWriting: false, refusal: null };
  const OFFER = "Huglead can read acme.example";
  const UNREAD = "We couldn't read acme.example";

  it.each([
    { isProblem: false, starts: OFFER, when: {} },
    { isProblem: false, starts: "Reading acme.example", when: { isUnread: true, isWriting: true } },
    { isProblem: true, starts: UNREAD, when: { isUnread: true } },
    {
      isProblem: true,
      starts: UNREAD,
      when: { isUnread: true, refusal: "not_understood" as const },
    },
    {
      isProblem: true,
      starts: "You've reached today's limit",
      when: { isUnread: true, refusal: "limit_reached" as const },
    },
    {
      isProblem: true,
      starts: "Your website doesn't say clearly",
      when: { refusal: "not_understood" as const },
    },
  ])("says $starts for $when", ({ isProblem, starts, when }) => {
    expect(profileDraftNote({ ...state, ...when })).toEqual({
      isProblem,
      text: expect.stringMatching(`^${starts}`),
    });
  });
});
