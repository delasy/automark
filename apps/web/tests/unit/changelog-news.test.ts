import { describe, expect, it } from "vitest";
import { isChangedAfter } from "../../src/lib/changelog-news";

describe("isChangedAfter", () => {
  it.each([
    ["2026-12-26", true],
    ["2026-12-25", false],
    ["2026-12-24", false],
  ])(
    "tells whether a change of %s is news to someone who signed up on 25 December",
    (date, isNews) => {
      expect(isChangedAfter({ date }, new Date("2026-12-25T09:00:00Z"))).toBe(isNews);
    },
  );
});
