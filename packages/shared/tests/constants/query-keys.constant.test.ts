import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { queryKeys } from "../../src/constants/query-keys.constant.js";

type KeyBuilder = (...args: string[]) => readonly unknown[];

const builders: [string, KeyBuilder][] = Object.entries(queryKeys);

const id = fc.oneof(fc.constantFrom("id_a", "id_b"), fc.uuid());

const builtKey = fc
  .constantFrom(...builders)
  .chain(([name, build]) =>
    fc
      .array(id, { minLength: build.length, maxLength: build.length })
      .map((args) => ({ name, args, key: build(...args) })),
  );

const organizationScopedKeys = (organization: string, slug: string): (readonly unknown[])[] => [
  queryKeys.billing(organization),
  queryKeys.companySearch(organization, slug),
  queryKeys.onboardingState(organization),
  queryKeys.organizationLast(organization),
  queryKeys.organizationMembers(organization),
  queryKeys.organizationPlan(organization),
  queryKeys.organizationProduct(organization),
  queryKeys.organizationSlugAvailable(slug, organization),
  queryKeys.organizations(organization),
];

describe("queryKeys", () => {
  it("gives every builder its own key for the same ids", () => {
    fc.assert(
      fc.property(fc.array(id, { minLength: 2, maxLength: 2 }), (args) => {
        const keys = builders.map(([, build]) =>
          JSON.stringify(build(...args.slice(0, build.length))),
        );

        expect(new Set(keys).size).toBe(builders.length);
      }),
    );
  });

  it("gives every builder and argument list its own key", () => {
    fc.assert(
      fc.property(builtKey, builtKey, (a, b) => {
        const sameInput = a.name === b.name && a.args.every((arg, index) => arg === b.args[index]);

        expect(JSON.stringify(a.key) === JSON.stringify(b.key)).toBe(sameInput);
      }),
    );
  });

  it("nests every organization key under the organizations root, so invalidating the root reaches it", () => {
    fc.assert(
      fc.property(id, id, (organization, slug) => {
        const parent = queryKeys.organizationsRoot();

        for (const child of organizationScopedKeys(organization, slug)) {
          expect(child.length).toBeGreaterThan(parent.length);
          expect(child.slice(0, parent.length)).toEqual(parent);
        }
      }),
    );
  });
});
