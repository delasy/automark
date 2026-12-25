import { describe, expect, it } from "vitest";
import { templateIssueLines } from "../../src/lib/template-labels";

describe("templateIssueLines", () => {
  it("names everything the lead is missing in one sentence", () => {
    const lines = templateIssueLines({ missing: ["first_name", "company"], tooLong: [] });

    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("this lead's first name and company");
  });

  it("blames the organization's owner, not the lead, for a missing sender's name", () => {
    expect(templateIssueLines({ missing: ["sender_name"], tooLong: [] })).toStrictEqual([
      expect.stringContaining("owner"),
    ]);
    expect(
      templateIssueLines({ missing: ["job_title", "sender_name"], tooLong: [] }),
    ).toStrictEqual([expect.stringContaining("job title"), expect.stringContaining("owner")]);
  });

  it("says by how much the message is too long, and where", () => {
    expect(
      templateIssueLines({
        missing: [],
        tooLong: [{ channel: "reply", length: 340, maxLength: 280 }],
      }),
    ).toStrictEqual(["Too long for a public reply: 340 of 280 characters."]);
  });
});
