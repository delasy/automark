import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { organizationWebsite, storedWebsite } from "../../../../src/engine/profile/website.js";

const ORGANIZATION_ID = "organization-1";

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
        const site = organizationWebsite(ORGANIZATION_ID, url);
        expect(storedWebsite({ organizationId: ORGANIZATION_ID, url: site.url })).toEqual(site);
      }),
    );
  });

  it("is null without a website", () => {
    expect(storedWebsite({ organizationId: ORGANIZATION_ID, url: null })).toBeNull();
  });
});
