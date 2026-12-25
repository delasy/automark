import { describe, expect, it } from "vitest";
import { statedDetails } from "../../../../src/engine/grading/stated-details.js";

const started = "Started as Head of Insurance Partnerships at Tern in June 2026.";

describe("statedDetails", () => {
  it.each([
    {
      text: `${started}\nTern: Technology, Information and Internet, 51-200 employees, Portugal.\nBased in Porto, Portugal.`,
      stated: { industry: "Technology, Information and Internet", location: "Porto, Portugal" },
    },
    { text: `${started}\nTern: Retail.`, stated: { industry: null, location: null } },
    {
      text: `${started}\nLark: Retail, 50 employees.\nBased in Porto.`,
      stated: { industry: null, location: "Porto" },
    },
    { text: started, stated: { industry: null, location: null } },
  ])("reads $stated of a person in a new role", ({ stated, text }) => {
    expect(statedDetails({ companyName: "Tern", kind: "job_change", text })).toEqual(stated);
  });

  it.each([
    { text: "Tern is hiring: Buyer (m/w/d) (Porto, Portugal).", location: "Porto, Portugal" },
    { text: "Tern is hiring: Buyer.", location: null },
    { text: "Tern is hiring: Buyer (m/w/d).", location: null },
    { text: "Tern is hiring: Buyer (all genders).", location: null },
    {
      text: "Hiring for several roles at Tern: Clerk, Buyer and 1 more.\nPosted in the last 30 days: Clerk, Buyer (Export).",
      location: null,
    },
  ])("reads the place $location of an open job", ({ location, text }) => {
    expect(statedDetails({ companyName: "Tern", kind: "hiring", text })).toEqual({
      industry: null,
      location,
    });
  });
});
