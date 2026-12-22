import { describe, expect, it } from "vitest";
import { containsAngleBrackets, containsLink } from "../../src/utils/link-detection.util.js";

describe("containsAngleBrackets", () => {
  it("detects a < character anywhere in the value", () => {
    expect(containsAngleBrackets("<script>alert(1)</script>")).toBe(true);
    expect(containsAngleBrackets("a < b")).toBe(true);
  });

  it("detects a > character anywhere in the value", () => {
    expect(containsAngleBrackets("a > b")).toBe(true);
  });

  it("returns false for a name with other punctuation", () => {
    expect(containsAngleBrackets("O'Brien & Co.")).toBe(false);
  });

  it("returns false for the empty string", () => {
    expect(containsAngleBrackets("")).toBe(false);
  });
});

describe("containsLink", () => {
  it.each([
    "https://x",
    "http:evil",
    "HtTpS://x",
    "ftp://files.internal",
    "ftps:archive",
    "mailto:spam@evil.example",
    "tel:+1555000",
    "data:text/html,hi",
    "javascript:alert(1)",
  ])("rejects the explicit scheme in %j", (value) => {
    expect(containsLink(value)).toBe(true);
  });

  it("rejects any scheme:// form", () => {
    expect(containsLink("ssh://host")).toBe(true);
    expect(containsLink("myapp+beta://deep/link")).toBe(true);
  });

  it("rejects a www. prefix on a word boundary regardless of case", () => {
    expect(containsLink("see www.deals now")).toBe(true);
    expect(containsLink("WWW.EVIL.COM")).toBe(true);
    expect(containsLink("www.x")).toBe(true);
  });

  it("rejects a protocol-relative // at the start or after whitespace", () => {
    expect(containsLink("//evil")).toBe(true);
    expect(containsLink("click //cdn now")).toBe(true);
  });

  it.each([
    "evil.com",
    "EVIL.COM",
    "free-crypto.xyz",
    "a.b.evil.com",
    "(evil.com)",
    "win@evil.com",
    "Get free crypto at evil.com",
  ])("rejects the bare domain in %j", (value) => {
    expect(containsLink(value)).toBe(true);
  });

  it("rejects a punycode xn-- label", () => {
    expect(containsLink("visit xn--evil today")).toBe(true);
  });

  it("rejects fullwidth and ideographic-dot obfuscation via NFKC + dot mapping", () => {
    expect(containsLink("ｗｗｗ．evil．com")).toBe(true);
    expect(containsLink("evil。com")).toBe(true);
    expect(containsLink("evil｡com")).toBe(true);
    expect(containsLink("ｅｖｉｌ．ｃｏｍ")).toBe(true);
  });

  it.each([
    "O'Brien",
    "Design & Co",
    "node.js fan",
    "Dr. Smith",
    "Web 2.0",
    "I love my dev team",
    "Grand Hotel: Lobby",
    "Alice",
  ])("passes the legitimate name %j", (value) => {
    expect(containsLink(value)).toBe(false);
  });

  it("returns false for the empty string", () => {
    expect(containsLink("")).toBe(false);
  });

  it("returns quickly for a ~256 KB dotted-label string instead of catastrophically backtracking", () => {
    const payload = "a.".repeat(128 * 1024);
    const start = performance.now();
    const result = containsLink(payload);
    const elapsedMs = performance.now() - start;

    expect(result).toBe(true);
    expect(elapsedMs).toBeLessThan(1000);
  }, 3000);
});
