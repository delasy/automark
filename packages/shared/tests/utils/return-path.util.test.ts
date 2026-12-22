import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { routes } from "../../src/constants/route.constant.js";
import {
  postSignInPath,
  safeReturnPath,
  withReturnPath,
} from "../../src/utils/return-path.util.js";

const SITE_ORIGINS = ["https://automark.example", "http://localhost:3000"] as const;

const PIECES = [
  "/",
  "//",
  "\\",
  ".",
  "..",
  "%2e",
  "%2F",
  "%5C",
  "?",
  "#",
  "&",
  "=",
  "@",
  ":",
  "\t",
  "\n",
  "\r",
  " ",
  "account",
  "evil.example",
  "javascript:",
  "https:",
  "data:",
] as const;

const ValueArb = fc
  .array(fc.constantFrom(...PIECES), { maxLength: 8 })
  .map((parts) => parts.join(""));

const SitePathArb = fc
  .tuple(fc.webPath(), fc.option(fc.webQueryParameters()), fc.option(fc.webFragments()))
  .map(([path, query, fragment]) => {
    const page = `/${path.replace(/^\/+/u, "")}`;
    return `${page}${query === null ? "" : `?${query}`}${fragment === null ? "" : `#${fragment}`}`;
  })
  .filter((value) => !new URL(value, SITE_ORIGINS[0]).pathname.startsWith("//"));

function page(value: string, origin: string): string {
  const url = new URL(value, origin);
  return `${url.origin}${url.pathname}${url.search}${url.hash}`;
}

const LeavingSiteArb = fc.oneof(
  fc.webUrl(),
  fc.domain().map((host) => `//${host}/account`),
  fc.domain().map((host) => `/\\${host}/account`),
  fc.domain().map((host) => `\\\\${host}`),
  fc.domain().map((host) => `/\t/${host}`),
  fc.domain().map((host) => `/\n/${host}`),
  fc.domain().map((host) => `/.//${host}`),
  fc.domain().map((host) => `javascript://${host}/%0aalert(1)`),
  fc.domain().map((host) => host),
);

describe("safeReturnPath", () => {
  it("only ever returns a path that stays on whichever site follows it, and returns it unchanged when given it again", () => {
    fc.assert(
      fc.property(ValueArb, fc.constantFrom(...SITE_ORIGINS), (value, origin) => {
        const path = safeReturnPath(value);

        if (path === null) {
          return;
        }

        expect(new URL(path, origin).origin).toBe(origin);
        expect(path.startsWith("//")).toBe(false);
        expect(path).not.toContain("\\");
        expect(safeReturnPath(path)).toBe(path);
      }),
    );
  });

  it("keeps a page on the site, query and fragment included, as the same address", () => {
    fc.assert(
      fc.property(SitePathArb, fc.constantFrom(...SITE_ORIGINS), (value, origin) => {
        const path = safeReturnPath(value);

        expect(path).not.toBeNull();
        expect(page(path ?? "", origin)).toBe(page(value, origin));
      }),
    );
  });

  it("refuses an absolute or protocol-relative address, a backslash or a control character that names another host", () => {
    fc.assert(
      fc.property(LeavingSiteArb, (value) => {
        expect(safeReturnPath(value)).toBeNull();
      }),
    );
  });

  it("refuses nothing given", () => {
    expect(safeReturnPath(null)).toBeNull();
    expect(safeReturnPath(undefined)).toBeNull();
    expect(safeReturnPath("")).toBeNull();
  });
});

describe("postSignInPath", () => {
  it("is the dashboard for anything that is not a path on the site", () => {
    fc.assert(
      fc.property(LeavingSiteArb, (value) => {
        expect(postSignInPath(value)).toBe(routes.dashboard);
      }),
    );
    expect(postSignInPath(null)).toBe(routes.dashboard);
  });
});

describe("withReturnPath", () => {
  it("carries a page on the site in the link's next param, read back as the same page", () => {
    fc.assert(
      fc.property(
        SitePathArb,
        fc.constantFrom(routes.login, routes.resetPassword),
        (value, base) => {
          const url = new URL(withReturnPath(base, value), SITE_ORIGINS[0]);

          expect(url.pathname).toBe(base);
          expect(url.searchParams.get("next")).toBe(safeReturnPath(value));
        },
      ),
    );
  });

  it("adds the return path after a query the link already has", () => {
    const url = new URL(
      withReturnPath(`${routes.login}?email=a%40b.c`, "/account?x=1"),
      SITE_ORIGINS[0],
    );

    expect(url.searchParams.get("email")).toBe("a@b.c");
    expect(url.searchParams.get("next")).toBe("/account?x=1");
  });

  it("leaves the link as it is when the return path would leave the site", () => {
    fc.assert(
      fc.property(LeavingSiteArb, (value) => {
        expect(withReturnPath(routes.login, value)).toBe(routes.login);
      }),
    );
  });
});
