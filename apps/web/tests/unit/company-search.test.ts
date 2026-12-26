import { describe, expect, it } from "vitest";
import {
  companyPageText,
  companySearchQuery,
  companySearchText,
  xAccountText,
  type CompanySearchState,
  type XAccountSearchState,
} from "../../src/lib/company-search";

describe("companySearchQuery", () => {
  it.each([
    ["acme", "acme"],
    ["  Acme,  Inc. ", "acme, inc."],
    ["\u682a\u5f0f\u4f1a\u793e", "\u682a\u5f0f\u4f1a\u793e"],
  ])("searches for %j", (text, query) => {
    expect(companySearchQuery(text)).toBe(query);
  });

  it.each([
    "",
    "ac",
    "a - c !",
    "globex.example",
    "https://globex.example/about",
    "linkedin.com/company/globex",
    "linkedin.com/in/jane-doe",
    "jane@globex.example",
    "a".repeat(81),
  ])("never sends %j", (text) => {
    expect(companySearchQuery(text)).toBeNull();
  });
});

const COMPANY = {
  description: null,
  linkedinUrl: "https://linkedin.com/company/globex",
  name: "Globex",
};

describe("companySearchText", () => {
  it.each<[CompanySearchState, string | null]>([
    [{ status: "idle" }, null],
    [{ status: "searching" }, "Searching\u2026"],
    [{ companies: [COMPANY], status: "found" }, null],
    [{ companies: [], status: "found" }, "No company found on LinkedIn."],
    [{ reason: "offline", status: "stopped" }, "You're offline. You can still add it."],
    [
      { reason: "limit_reached", status: "stopped" },
      "You've reached the search limit. You can still add it.",
    ],
  ])("says what the search does: %j", (search, text) => {
    expect(companySearchText(search)).toBe(text);
  });
});

describe("companyPageText", () => {
  it.each<[CompanySearchState, string | null]>([
    [{ status: "idle" }, null],
    [{ status: "searching" }, "Searching\u2026"],
    [{ companies: [COMPANY], status: "found" }, null],
    [{ companies: [], status: "found" }, "No company found on LinkedIn. Paste its LinkedIn page."],
    [
      { reason: "limit_reached", status: "stopped" },
      "You've reached the search limit. Paste its LinkedIn page.",
    ],
  ])("says how to find the page: %j", (search, text) => {
    expect(companyPageText(search)).toBe(text);
  });
});

describe("xAccountText", () => {
  it.each<[XAccountSearchState, string | null]>([
    [{ status: "idle" }, null],
    [{ status: "searching" }, "Looking for its X account\u2026"],
    [{ status: "found", xHandle: "globex" }, null],
    [{ status: "found", xHandle: null }, "No X account found."],
    [{ reason: "limit_reached", status: "stopped" }, "You've reached the search limit."],
  ])("says how the search for the account goes: %j", (search, text) => {
    expect(xAccountText(search)).toBe(text);
  });
});
