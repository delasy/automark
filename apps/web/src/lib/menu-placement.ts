export interface MenuPlacementInput {
  buttonBottom: number;
  buttonTop: number;
  menuHeight: number;
  opensUpwards: boolean;
  viewportHeight: number;
}

export interface MenuPlacement {
  scrollBy: number;
  side: "bottom" | "top";
}

const MENU_GAP = 8;
const VIEWPORT_MARGIN = 16;
const HEADER_CLEARANCE = 88;

/** Below the button when the menu fits there, else above it, else below with the page scrolled up. */
export function menuPlacement({
  buttonBottom,
  buttonTop,
  menuHeight,
  opensUpwards,
  viewportHeight,
}: Readonly<MenuPlacementInput>): MenuPlacement {
  const hiddenBelow = buttonBottom + MENU_GAP + menuHeight + VIEWPORT_MARGIN - viewportHeight;

  if (hiddenBelow <= 0) {
    return { scrollBy: 0, side: "bottom" };
  }

  const roomAbove = Math.max(0, buttonTop - HEADER_CLEARANCE);

  if (opensUpwards && roomAbove >= menuHeight + MENU_GAP) {
    return { scrollBy: 0, side: "top" };
  }

  return { scrollBy: Math.min(hiddenBelow, roomAbove), side: "bottom" };
}

/** The row a menu's arrow, Home and End keys lead to, or null for any other key. */
export function menuRowAfterKey(key: string, current: number, count: number): number | null {
  switch (key) {
    case "ArrowDown":
      return (current + 1) % count;
    case "ArrowUp":
      return (Math.max(current, 0) - 1 + count) % count;
    case "End":
      return count - 1;
    case "Home":
      return 0;
    default:
      return null;
  }
}
