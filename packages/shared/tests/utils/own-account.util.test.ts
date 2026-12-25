import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  companyAddress,
  confirmedAccounts,
  linkedinCompanyUrl,
  linkedinProfileUrl,
  publicHostName,
  xHandle,
} from "../../src/utils/own-account.util.js";

const ACME = "https://linkedin.com/company/acme";
const ADA = "https://linkedin.com/in/ada-lovelace";

describe("own accounts", () => {
  it.each([
    ["linkedin.com/company/acme", ACME],
    [" https://www.linkedin.com/company/Acme/about/?trk=1 ", ACME],
    ["https://uk.linkedin.com/company/acme", ACME],
    [ADA, null],
    ["https://notlinkedin.com/company/acme", null],
    ["https://linkedin.com/company/", null],
    ["acme", null],
    ["http://", null],
  ])("reads the company page %j", (text, expected) => {
    expect(linkedinCompanyUrl(text)).toBe(expected);
  });

  it.each([
    ["linkedin.com/in/Ada-Lovelace/", ADA],
    ["https://www.linkedin.com/in/ACoAABcDeF", "https://linkedin.com/in/ACoAABcDeF"],
    [ACME, null],
  ])("reads the personal page %j", (text, expected) => {
    expect(linkedinProfileUrl(text)).toBe(expected);
  });

  it.each([
    ["@acme", "acme"],
    ["Acme_HQ", "Acme_HQ"],
    ["https://x.com/acme/status/1", "acme"],
    ["www.twitter.com/@acme", "acme"],
    ["https://x.com/home", null],
    ["search", null],
    ["https://x.com", null],
    ["https://acme.example/acme", null],
    ["a_handle_that_is_too_long", null],
    ["two words", null],
    ["", null],
  ])("reads the X account %j", (text, expected) => {
    expect(xHandle(text)).toBe(expected);
  });
});

describe("publicHostName", () => {
  it("reads one name from every way to write a host, and reads its own answer the same", () => {
    fc.assert(
      fc.property(fc.domain(), fc.boolean(), (domain, isUpper) => {
        const typed = ` www.${domain} `;

        expect(publicHostName(isUpper ? typed.toUpperCase() : typed)).toBe(domain);
        expect(publicHostName(domain)).toBe(domain);
      }),
    );
  });

  it.each([
    ["app.rival.example", "app.rival.example"],
    ["xn--e1afmkfd.xn--p1ai", "xn--e1afmkfd.xn--p1ai"],
    ["www.com", "www.com"],
    ["rival", null],
    ["localhost", null],
    ["app.localhost", null],
    ["printer.local", null],
    ["crm.internal", null],
    ["203.0.113.10", null],
    ["[2001:db8::1]", null],
    ["rival.example:8080", null],
    ["rival.example/pricing", null],
    ["https://rival.example", null],
    ["robin@rival.example", null],
    ["", null],
  ])("reads the host name %j", (text, expected) => {
    expect(publicHostName(text)).toBe(expected);
  });
});

describe("companyAddress", () => {
  it.each([
    "linkedin.com/company/acme",
    "https://www.linkedin.com/company/Acme/about/?trk=1",
    " https://de.linkedin.com/company/acme/ ",
  ])("knows the LinkedIn page of a company in %j", (text) => {
    expect(companyAddress(text)).toEqual({ linkedinUrl: ACME, type: "linkedin" });
  });

  it.each([
    ["rival.example", "rival.example"],
    [" https://www.Rival.example/pricing?plan=pro#faq ", "rival.example"],
    ["www.rival.example/blog", "rival.example"],
    ["http://app.rival.example:8080", "app.rival.example"],
    ["https://m\u00fcller.example", "xn--mller-kva.example"],
    ["linkedin.com", "linkedin.com"],
    ["https://x.com/", "x.com"],
    ["facebook.com", "facebook.com"],
    ["https://www.g2.com/?utm_source=mail", "g2.com"],
    ["https://github.com/", "github.com"],
    ["notfacebook.com/rival", "notfacebook.com"],
    ["facebook.com.rival.example/about", "facebook.com.rival.example"],
  ])("knows the website in %j", (text, domain) => {
    expect(companyAddress(text)).toEqual({ domain, type: "website" });
  });

  it.each([
    "https://www.linkedin.com/in/ada-lovelace",
    "linkedin.com/feed",
    "https://x.com/acme",
    "https://localhost:3000",
    "http://",
    "https://203.0.113.10/acme",
    "https://two words.example",
    "robin@rival.example",
  ])("knows that %j is an address of no company", (text) => {
    expect(companyAddress(text)).toEqual({ type: "unusable" });
  });

  it.each([
    "https://www.facebook.com/rival",
    "m.facebook.com/rival",
    "instagram.com/rival",
    "https://www.youtube.com/@rival",
    "tiktok.com/@rival",
    "https://www.crunchbase.com/organization/rival",
    "https://www.g2.com/products/rival/reviews",
    "capterra.com/p/1/Rival/",
    "https://uk.trustpilot.com/review/rival.example",
    "producthunt.com/products/rival",
    "github.com/rival",
    "https://www.glassdoor.com/Overview/rival.htm",
    "https://en.wikipedia.org/wiki/Rival",
    "https://apps.apple.com/app/rival/id1",
    "https://play.google.com/store/apps/details?id=example.rival",
  ])("does not take the page %j for the website of a company", (text) => {
    expect(companyAddress(text)).toEqual({ type: "unusable" });
  });

  it.each(["", "Acme", "Acme, Inc.", "Acme Inc.", "AT&T", "Rival.example Ltd", "24/7 Repairs"])(
    "leaves the name %j alone",
    (text) => {
      expect(companyAddress(text)).toBeNull();
    },
  );

  it("reads the same website however it is written, in a form that can be saved", () => {
    fc.assert(
      fc.property(
        fc.domain().filter((domain) => companyAddress(domain) !== null),
        fc.constantFrom("", "https://", "http://", "www.", "HTTPS://WWW."),
        fc.constantFrom("", "/", "/pricing", "/a/b?c=d#e"),
        (domain, start, end) => {
          const address = companyAddress(`${start}${domain}${end}`);

          expect(address).toEqual({ domain, type: "website" });
          expect(publicHostName(domain)).toBe(domain);
        },
      ),
    );
  });
});

describe("confirmedAccounts", () => {
  it("leaves out every account the user has not saved", () => {
    const accounts = {
      companyLinkedinUrl: ACME,
      companyXHandle: "acme",
      personalLinkedinUrl: ADA,
      personalXHandle: null,
    };

    expect(
      confirmedAccounts({ ...accounts, confirmed: ["companyXHandle", "personalXHandle"] }),
    ).toEqual({ ...accounts, companyLinkedinUrl: null, personalLinkedinUrl: null });
    expect(confirmedAccounts({ ...accounts, confirmed: [] })).toEqual({
      companyLinkedinUrl: null,
      companyXHandle: null,
      personalLinkedinUrl: null,
      personalXHandle: null,
    });
  });
});
