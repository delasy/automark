import { routes } from "@huglead/shared/constants";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { opensWithoutPlan } from "../../src/lib/unpaid-access";

const slug = fc.stringMatching(/^[a-z0-9]+(?:-[a-z0-9]+){0,2}$/u);
const segments = fc.array(
  fc.oneof(fc.constantFrom("connect", "settings", "billing", "members"), fc.webSegment()),
  { maxLength: 3 },
);

describe("opensWithoutPlan", () => {
  it("opens Connect", () => {
    fc.assert(
      fc.property(slug, (own) => {
        expect(opensWithoutPlan(routes.organizationConnect(own), own)).toBe(true);
      }),
    );
  });

  it("opens no other page of the organization, and none of another one", () => {
    fc.assert(
      fc.property(slug, slug, segments, (own, other, rest) => {
        const pathname = routes.organizationPath(other, rest);
        fc.pre(pathname !== `/${own}/connect`);

        expect(opensWithoutPlan(pathname, own)).toBe(false);
      }),
    );
  });
});
