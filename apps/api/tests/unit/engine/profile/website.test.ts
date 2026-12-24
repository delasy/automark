import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { storedWebsite, teamWebsite } from "../../../../src/engine/profile/website.js";

const TEAM_ID = "team-1";

const website = fc
  .webUrl({
    authoritySettings: { withPort: true },
    validSchemes: ["https"],
    withFragments: true,
    withQueryParameters: true,
  })
  .chain((url) => fc.constantFrom(url, url.replace("://", "://www."), `${url}/`, `${url}//`))
  .map((url) => new URL(url));

describe("storedWebsite", () => {
  it("gives the website that was stored, for every way to write it", () => {
    fc.assert(
      fc.property(website, (url) => {
        const site = teamWebsite(TEAM_ID, url);
        expect(storedWebsite({ teamId: TEAM_ID, url: site.url })).toEqual(site);
      }),
    );
  });

  it("is null without a website", () => {
    expect(storedWebsite({ teamId: TEAM_ID, url: null })).toBeNull();
  });
});
