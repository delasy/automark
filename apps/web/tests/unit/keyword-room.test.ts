import { describe, expect, it } from "vitest";
import { keywordRoomNotes } from "../../src/lib/keyword-room";

describe("keywordRoomNotes", () => {
  it("names the keywords each full source is not searched for", () => {
    const waiting = [
      { keyword: "late invoices", sources: ["linkedin" as const] },
      { keyword: "unpaid work", sources: ["linkedin" as const, "reddit" as const] },
    ];

    expect(keywordRoomNotes(waiting, ["paid late", "late invoices", "unpaid work"])).toEqual([
      "Reddit has no room left for these: unpaid work.",
      "LinkedIn has no room left for these: late invoices, unpaid work.",
      "Removing another keyword makes room.",
    ]);
    expect(keywordRoomNotes(waiting, ["paid late", "late invoices"])).toEqual([
      "LinkedIn has no room left for these: late invoices.",
      "Removing another keyword makes room.",
    ]);
    expect(keywordRoomNotes(waiting, ["paid late"])).toEqual([]);
  });

  it("does not list them all when a source has room for none", () => {
    const waiting = [{ keyword: "late invoices", sources: ["linkedin" as const] }];

    expect(keywordRoomNotes(waiting, ["late invoices"])).toEqual([
      "LinkedIn has no room left for any of them.",
    ]);
  });
});
