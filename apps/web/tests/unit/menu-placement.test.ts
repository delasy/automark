import { describe, expect, it } from "vitest";
import { menuPlacement, menuRowAfterKey } from "../../src/lib/menu-placement";

const MENU = { menuHeight: 300, opensUpwards: true, viewportHeight: 800 } as const;

describe("menuPlacement", () => {
  it("opens below the button while the menu fits there", () => {
    expect(menuPlacement({ ...MENU, buttonBottom: 476, buttonTop: 432 })).toEqual({
      scrollBy: 0,
      side: "bottom",
    });
  });

  it("opens above the button when only that side has room", () => {
    expect(menuPlacement({ ...MENU, buttonBottom: 477, buttonTop: 433 })).toEqual({
      scrollBy: 0,
      side: "top",
    });
  });

  it("scrolls the button up when the menu may not open upwards", () => {
    expect(
      menuPlacement({ ...MENU, buttonBottom: 700, buttonTop: 652, opensUpwards: false }),
    ).toEqual({ scrollBy: 224, side: "bottom" });
  });

  it("never scrolls the button under the header", () => {
    expect(
      menuPlacement({ ...MENU, buttonBottom: 180, buttonTop: 132, viewportHeight: 400 }),
    ).toEqual({ scrollBy: 44, side: "bottom" });
    expect(
      menuPlacement({ ...MENU, buttonBottom: 100, buttonTop: 52, viewportHeight: 300 }),
    ).toEqual({ scrollBy: 0, side: "bottom" });
  });
});

describe("menuRowAfterKey", () => {
  it("moves one row at a time and around the ends", () => {
    expect(menuRowAfterKey("ArrowDown", 0, 6)).toBe(1);
    expect(menuRowAfterKey("ArrowDown", 5, 6)).toBe(0);
    expect(menuRowAfterKey("ArrowUp", 1, 6)).toBe(0);
    expect(menuRowAfterKey("ArrowUp", 0, 6)).toBe(5);
  });

  it("starts at an end when no row has focus", () => {
    expect(menuRowAfterKey("ArrowDown", -1, 6)).toBe(0);
    expect(menuRowAfterKey("ArrowUp", -1, 6)).toBe(5);
  });

  it("jumps to the ends and leaves other keys alone", () => {
    expect(menuRowAfterKey("Home", 3, 6)).toBe(0);
    expect(menuRowAfterKey("End", 3, 6)).toBe(5);
    expect(menuRowAfterKey("a", 3, 6)).toBeNull();
  });
});
