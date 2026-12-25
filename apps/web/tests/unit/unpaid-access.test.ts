import { routes } from "@huglead/shared/constants";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { opensWithoutPlan } from "../../src/lib/unpaid-access";

const slug = fc.stringMatching(/^[a-z0-9]+(?:-[a-z0-9]+){0,2}$/u);
const viewerRole = fc.constantFrom("owner", "admin", "member");
const segments = fc.array(
  fc.oneof(fc.constantFrom("connect", "settings", "billing", "members"), fc.webSegment()),
  { maxLength: 3 },
);

describe("opensWithoutPlan", () => {
  it("opens Connect to everyone, and Leads to the owner alone", () => {
    fc.assert(
      fc.property(slug, viewerRole, (own, role) => {
        const organization = { slug: own, viewerRole: role };

        expect(opensWithoutPlan(routes.organizationConnect(own), organization)).toBe(true);
        expect(opensWithoutPlan(routes.organizationHome(own), organization)).toBe(role === "owner");
      }),
    );
  });

  it("opens no other page of the organization, and none of another one", () => {
    fc.assert(
      fc.property(slug, slug, viewerRole, segments, (own, other, role, rest) => {
        const pathname = routes.organizationPath(other, rest);
        fc.pre(pathname !== `/${own}/connect` && pathname !== `/${own}`);

        expect(opensWithoutPlan(pathname, { slug: own, viewerRole: role })).toBe(false);
      }),
    );
  });
});
