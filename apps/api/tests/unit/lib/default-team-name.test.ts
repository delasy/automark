import { team } from "@huglead/shared/constants";
import { teamNameSchema } from "@huglead/shared/validators";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { defaultTeamName } from "../../../src/lib/default-team-name.js";

const OWNER_MAX_LENGTH = team.name.MAX_LENGTH - "'s team".length;

const accountName = fc.oneof(
  fc.string({ unit: "grapheme", maxLength: 120 }),
  fc.string({ unit: "binary", maxLength: 120 }),
  fc.constantFrom("", " ", "<b>", "www.example.com", "Visit https://example.com now"),
);

describe("defaultTeamName", () => {
  it("names the team after its owner", () => {
    expect(defaultTeamName(" Ada Lovelace ")).toBe("Ada Lovelace's team");
  });

  it("cuts a long account name so the whole team name fits", () => {
    expect(defaultTeamName("a".repeat(200))).toBe(`${"a".repeat(OWNER_MAX_LENGTH)}'s team`);
  });

  it("does not leave half an emoji where it cuts", () => {
    const kept = "a".repeat(OWNER_MAX_LENGTH - 1);

    expect(defaultTeamName(`${kept}\u{1F680}rocket`)).toBe(`${kept}'s team`);
  });

  it.each(["", "   ", "<script>", "www.example.com", "Ada https://example.com"])(
    "falls back to My team for the account name %j",
    (name) => {
      expect(defaultTeamName(name)).toBe("My team");
    },
  );

  it("gives every account name a team name the rules accept", () => {
    fc.assert(
      fc.property(accountName, (name) => {
        const teamName = defaultTeamName(name);

        expect(teamNameSchema.safeParse(teamName).data).toBe(teamName);
      }),
    );
  });
});
