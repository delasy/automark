import { changelogItems } from "@automark/shared/changelog";
import { afterEach, describe, expect, it, vi } from "vitest";
import { changelogMonthLabel, groupChangelogByMonth } from "../../src/lib/changelog.util";

describe("changelogMonthLabel", () => {
  it("names the UTC month and year of the ISO date", () => {
    expect(changelogMonthLabel("2026-01-01")).toBe("January 2026");
    expect(changelogMonthLabel("2025-12-31")).toBe("December 2025");
  });
});

describe("groupChangelogByMonth", () => {
  it("keeps every item in order and starts a group at each month change", () => {
    const groups = groupChangelogByMonth();

    expect(groups.flatMap((group) => group.items)).toEqual(changelogItems);
    for (const group of groups) {
      for (const item of group.items) {
        expect(changelogMonthLabel(item.date)).toBe(group.label);
      }
    }
    for (let index = 1; index < groups.length; index += 1) {
      expect(groups[index]?.label).not.toBe(groups[index - 1]?.label);
    }
  });
});

describe("groupChangelogByMonth with several items", () => {
  afterEach(() => {
    vi.doUnmock("@automark/shared/changelog");
    vi.resetModules();
  });

  it("groups items of one month together", async () => {
    const [item] = changelogItems;

    if (item === undefined) {
      throw new Error("the changelog has no items");
    }

    const items = [
      { ...item, id: "late", date: "2026-12-20" },
      { ...item, id: "early", date: "2026-12-02" },
      { ...item, id: "previous", date: "2026-11-30" },
    ];

    vi.resetModules();
    vi.doMock("@automark/shared/changelog", () => ({ changelogItems: items }));
    const isolated = await import("../../src/lib/changelog.util");

    expect(isolated.groupChangelogByMonth()).toEqual([
      { items: items.slice(0, 2), label: "December 2026" },
      { items: items.slice(2), label: "November 2026" },
    ]);
  });
});
