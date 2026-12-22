import { isReservedTeamSlug, team } from "@automark/shared/constants";
import { isPossibleTeamSlug, slugifyTeamName } from "@automark/shared/validators";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { suggestTeamName, teamSlugCandidates } from "../../../src/lib/team-suggestion.js";

const FREE_MAIL_ADDRESSES = [
  "ada@gmail.com",
  "ada@googlemail.com",
  "ada@outlook.com",
  "ada@hotmail.com",
  "ada@hotmail.co.uk",
  "ada@live.com",
  "ada@msn.com",
  "ada@yahoo.com",
  "ada@yahoo.co.jp",
  "ada@icloud.com",
  "ada@me.com",
  "ada@mac.com",
  "ada@aol.com",
  "ada@proton.me",
  "ada@protonmail.com",
  "ada@gmx.de",
  "ada@gmx.net",
  "ada@mail.com",
  "ada@yandex.ru",
  "ada@mail.ru",
  "ada@qq.com",
  "ada@163.com",
  "ada@zoho.com",
  "ada@fastmail.com",
  "ada@hey.com",
];

const domainLabel = fc.stringMatching(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).filter((label) => {
  return label.length <= 63;
});

describe("suggestTeamName", () => {
  it.each([
    ["ada@automark.example", "Automark"],
    ["x@mail.automark-labs.co.uk", "Automark Labs"],
    ["x@ops.automark.com.au", "Automark"],
    ["Ada@AUTOMARK.AI", "Automark"],
    ["x@north--star.io", "North Star"],
    ["x@globex.co", "Globex"],
  ])("names the team after the registrable domain of %s", (email, name) => {
    expect(suggestTeamName(email)).toBe(name);
  });

  it.each(FREE_MAIL_ADDRESSES)("suggests no name for the free-mail address %s", (email) => {
    expect(suggestTeamName(email)).toBeNull();
  });

  it.each([
    ["a domain with one label", "ada@localhost"],
    ["a punycode label", "ada@xn--bcher-kva.de"],
    ["a label too short for a team name", "ada@abc.io"],
  ])("suggests no name for %s", (_case, email) => {
    expect(suggestTeamName(email)).toBeNull();
  });
});

describe("teamSlugCandidates", () => {
  it("tries the name's slug, then -2 through -99, in order", () => {
    const candidates = teamSlugCandidates("Automark Labs");

    expect(candidates).toHaveLength(99);
    expect(candidates.slice(0, 3)).toEqual(["automark-labs", "automark-labs-2", "automark-labs-3"]);
    expect(candidates.at(-1)).toBe("automark-labs-99");
  });

  it("skips a reserved base and starts at -2", () => {
    expect(teamSlugCandidates("Support").slice(0, 2)).toEqual(["support-2", "support-3"]);
  });

  it("shortens a long base so every variant fits the slug length", () => {
    const name = "a".repeat(team.slug.MAX_LENGTH);

    const candidates = teamSlugCandidates(name);

    expect(candidates[1]).toBe(`${"a".repeat(team.slug.MAX_LENGTH - 2)}-2`);
    expect(candidates.at(-1)).toBe(`${"a".repeat(team.slug.MAX_LENGTH - 3)}-99`);
  });

  it("drops a hyphen the shortening leaves before the suffix", () => {
    const name = `${"a".repeat(team.slug.MAX_LENGTH - 3)} bcd`;

    expect(teamSlugCandidates(name)[1]).toBe(`${"a".repeat(team.slug.MAX_LENGTH - 3)}-2`);
  });

  it("has no candidates for a name with nothing to slug", () => {
    expect(teamSlugCandidates("Ωμέγα")).toEqual([]);
  });

  it("offers only valid, unreserved slugs, led by the name's own slug when it is one", () => {
    fc.assert(
      fc.property(domainLabel, (label) => {
        const name = suggestTeamName(`ada@${label}.io`);
        fc.pre(name !== null);
        const candidates = teamSlugCandidates(name ?? "");
        const base = slugifyTeamName(name ?? "");

        expect(candidates.every(isPossibleTeamSlug)).toBe(true);
        expect(candidates.some(isReservedTeamSlug)).toBe(false);
        expect(candidates[0]).toBe(isPossibleTeamSlug(base) ? base : `${base}-2`);
      }),
      { examples: [["support"], ["a".repeat(63)], ["north--star"]] },
    );
  });
});
