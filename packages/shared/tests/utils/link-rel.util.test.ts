import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { resolveLinkRel } from "../../src/utils/link-rel.util.js";

const PARTNER_REL = "noopener";
const EXTERNAL_REL = "nofollow noopener noreferrer";
const PARTNER_DOMAINS = ["partner.example"] as const;
const AUTOMARK_DOMAIN = "automark.example";
const FIRST_PARTY_REL = "noopener noreferrer";

function isOnDomain(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

function isOwnedHost(hostname: string): boolean {
  return [AUTOMARK_DOMAIN, ...PARTNER_DOMAINS].some((domain) => isOnDomain(hostname, domain));
}

function withCasing(value: string, upper: boolean[]): string {
  return [...value].map((char, index) => (upper[index] ? char.toUpperCase() : char)).join("");
}

const scheme = fc.constantFrom("http://", "https://", "//", "HTTPS://");
const label = fc.stringMatching(/^[a-z0-9]{1,10}$/);
const subdomains = fc
  .array(label, { maxLength: 3 })
  .map((labels) => labels.map((part) => `${part}.`).join(""));
const tail = fc.oneof(
  fc.constant(""),
  fc.webPath().filter((path) => path.startsWith("/") && !path.startsWith("//")),
  fc.webQueryParameters().map((query) => `/?${query}`),
  fc.webFragments().map((fragment) => `#${fragment}`),
);
const casing = fc.array(fc.boolean(), { maxLength: 60 });
const firstPartyRel = fc.option(fc.constant(FIRST_PARTY_REL), { nil: undefined });

const hrefOnHost = (host: fc.Arbitrary<string>) =>
  fc
    .tuple(scheme, host, tail, casing)
    .map(([prefix, hostname, rest, upper]) => `${prefix}${withCasing(hostname, upper)}${rest}`);

const partnerHost = fc
  .tuple(subdomains, fc.constantFrom(...PARTNER_DOMAINS))
  .map(([sub, domain]) => `${sub}${domain}`);
const automarkHost = subdomains.map((sub) => `${sub}${AUTOMARK_DOMAIN}`);
const otherHost = fc.domain().filter((hostname) => !isOwnedHost(hostname));

const ownedDomain = fc.constantFrom(AUTOMARK_DOMAIN, ...PARTNER_DOMAINS);
const lookalikeHost = fc.oneof(
  fc.tuple(ownedDomain, otherHost).map(([domain, other]) => `${domain}.${other}`),
  fc
    .tuple(subdomains, label, ownedDomain)
    .map(([sub, prefix, domain]) => `${sub}${prefix}${domain}`),
  fc
    .tuple(ownedDomain, fc.stringMatching(/^[a-z]{2,6}$/))
    .filter(([domain, tld]) => !domain.endsWith(`.${tld}`))
    .map(([domain, tld]) => `${domain.slice(0, domain.lastIndexOf("."))}.${tld}`),
);

const relativeHref = fc.oneof(
  tail.filter((rest) => rest !== "").map((rest) => (rest.startsWith("/?") ? rest.slice(1) : rest)),
  fc.webPath().map((path) => `/${path.replace(/^\/+/, "")}`),
);
const nonHttpHref = fc
  .tuple(fc.constantFrom("mailto:", "tel:", "MAILTO:"), fc.string({ maxLength: 20 }))
  .map(([prefix, rest]) => `${prefix}${rest}`);

describe("resolveLinkRel", () => {
  it("gives an allowlisted domain or any of its subdomains only noopener", () => {
    fc.assert(
      fc.property(hrefOnHost(partnerHost), firstPartyRel, (href, ownRel) => {
        expect(resolveLinkRel(href, ownRel)).toBe(PARTNER_REL);
      }),
    );
  });

  it("gives any other http(s) host, protocol-relative included, nofollow noopener noreferrer", () => {
    fc.assert(
      fc.property(hrefOnHost(otherHost), firstPartyRel, (href, ownRel) => {
        expect(resolveLinkRel(href, ownRel)).toBe(EXTERNAL_REL);
      }),
    );
  });

  it("gives a lookalike of an allowlisted or Automark domain nofollow", () => {
    fc.assert(
      fc.property(hrefOnHost(lookalikeHost), firstPartyRel, (href, ownRel) => {
        expect(resolveLinkRel(href, ownRel)).toBe(EXTERNAL_REL);
      }),
    );
  });

  it("keeps the caller's own rel on automark.example and its subdomains, never adding nofollow", () => {
    fc.assert(
      fc.property(hrefOnHost(automarkHost), firstPartyRel, (href, ownRel) => {
        expect(resolveLinkRel(href, ownRel)).toBe(ownRel);
      }),
    );
  });

  it("adds no rel to a relative href", () => {
    fc.assert(
      fc.property(relativeHref, firstPartyRel, (href, ownRel) => {
        expect(resolveLinkRel(href, ownRel)).toBeUndefined();
      }),
    );
  });

  it("adds no rel to a mailto: or tel: href", () => {
    fc.assert(
      fc.property(nonHttpHref, firstPartyRel, (href, ownRel) => {
        expect(resolveLinkRel(href, ownRel)).toBeUndefined();
      }),
    );
  });

  it.each(["mailto:// !", "tel://[", "MAILTO:// !"])(
    "adds no rel to the non-http href %j, even though it can't be parsed as a URL",
    (href) => {
      expect(resolveLinkRel(href, FIRST_PARTY_REL)).toBeUndefined();
    },
  );

  it.each(["mai\tlto:ada@example.com", "\u0001tel:+15550100", "te\nl:+15550100"])(
    "adds no rel to the non-http href %j, whose scheme the URL parser reads past tabs and control characters",
    (href) => {
      expect(resolveLinkRel(href, FIRST_PARTY_REL)).toBeUndefined();
    },
  );

  it.each(["https://", "http://exa mple.com", "https://[::1", "http://argorant.com:99999/"])(
    "treats the unparseable absolute href %j as any other host",
    (href) => {
      expect(resolveLinkRel(href, FIRST_PARTY_REL)).toBe(EXTERNAL_REL);
    },
  );
});
