import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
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
