import { describe, expect, it } from "vitest";
import {
  linkedinCompanyUrl,
  linkedinProfileUrl,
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
