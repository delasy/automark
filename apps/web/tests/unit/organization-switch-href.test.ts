import { routes } from "@huglead/shared/constants";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { organizationSwitchHref } from "../../src/lib/organization-switch";

const slug = fc.stringMatching(/^[a-z0-9]+(?:-[a-z0-9]+){0,2}$/u);
const twoSlugs = fc.uniqueArray(slug, { maxLength: 2, minLength: 2 });
const segment = fc.webSegment().filter((value) => value.length > 0);
const trailingSlash = fc.constantFrom("", "/");

describe("organizationSwitchHref", () => {
  it("keeps the same organization page when switching from one of the active organization's other pages", () => {
    fc.assert(
      fc.property(
        twoSlugs,
        segment,
        fc.array(segment, { maxLength: 3 }),
        trailingSlash,
        ([active = "", next = ""], first, rest, end) => {
          const segments = [first, ...rest];

          expect(
            organizationSwitchHref(`/${active}/${segments.join("/")}${end}`, active, next),
          ).toBe(routes.organizationPath(next, segments));
        },
      ),
    );
  });

  it("opens the picked organization's home from a path outside the active organization", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(slug, { maxLength: 3, minLength: 3 }),
        fc.array(segment, { maxLength: 3 }),
        ([active = "", next = "", elsewhere = ""], rest) => {
          expect(organizationSwitchHref("/", active, next)).toBe(routes.organizationHome(next));
          expect(organizationSwitchHref(`/${[elsewhere, ...rest].join("/")}`, active, next)).toBe(
            routes.organizationHome(next),
          );
        },
      ),
    );
  });
});
