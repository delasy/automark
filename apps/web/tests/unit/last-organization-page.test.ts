import { routes } from "@huglead/shared/constants";
import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reportError } from "../../src/lib/error-reporting";
import {
  lastOrganizationPageHref,
  rememberOrganizationPage,
} from "../../src/lib/last-organization-page";

vi.mock("../../src/lib/error-reporting");

const ACME = { id: "organization-1", slug: "acme" };
const OTHER = { id: "organization-2", slug: "other" };

const slug = fc.stringMatching(/^[a-z0-9]+(?:-[a-z0-9]+){0,2}$/u);
const segment = fc.webSegment().filter((value) => value.length > 0 && value !== "settings");
const search = fc.webQueryParameters();

function stubSessionStorage(): void {
  const items = new Map<string, string>();

  vi.stubGlobal("window", {
    sessionStorage: {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => {
        items.set(key, value);
      },
    },
  });
}

function blockedStorage(): never {
  throw new Error("blocked");
}

beforeEach(stubSessionStorage);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(reportError).mockClear();
});

describe("the last page outside an organization's settings", () => {
  it("comes back with its search, under the organization's current slug", () => {
    fc.assert(
      fc.property(
        slug,
        slug,
        fc.array(segment, { maxLength: 3 }),
        search,
        (before, after, segments, query) => {
          const suffix = query === "" ? "" : `?${query}`;

          rememberOrganizationPage(
            { id: ACME.id, slug: before },
            routes.organizationPath(before, segments),
            query,
          );

          expect(lastOrganizationPageHref({ id: ACME.id, slug: after })).toBe(
            `${routes.organizationPath(after, segments)}${suffix}`,
          );
        },
      ),
    );
  });

  it("stays the same while settings, the account or another organization is open", () => {
    rememberOrganizationPage(ACME, routes.organizationConnect(ACME.slug), "");

    for (const pathname of [
      routes.organizationSettings(ACME.slug),
      routes.organizationBilling(ACME.slug),
      routes.organizationHome(OTHER.slug),
      routes.organizationHome(`${ACME.slug}-2`),
      routes.account,
    ]) {
      rememberOrganizationPage(ACME, pathname, "");
    }

    expect(lastOrganizationPageHref(ACME)).toBe(routes.organizationConnect(ACME.slug));
  });

  it("is each organization's own, and its leads when none was opened yet", () => {
    rememberOrganizationPage(ACME, routes.organizationConnect(ACME.slug), "");

    expect(lastOrganizationPageHref(OTHER)).toBe(routes.organizationHome(OTHER.slug));
  });

  it("is the leads page when the browser blocks storage", () => {
    vi.stubGlobal("window", {
      sessionStorage: { getItem: blockedStorage, setItem: blockedStorage },
    });

    rememberOrganizationPage(ACME, routes.organizationConnect(ACME.slug), "");

    expect(lastOrganizationPageHref(ACME)).toBe(routes.organizationHome(ACME.slug));
  });
});
